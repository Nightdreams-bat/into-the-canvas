import 'dotenv/config';
import OpenAI from 'openai';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
if (!process.env.OPENAI_API_KEY) {
  console.error('Optional API analysis requires OPENAI_API_KEY in .env. Run npm run ingest -- 11417 for the curated, key-free demo.');
  process.exit(1);
}
const client = new OpenAI();
const sceneModel = process.env.MODEL ?? 'gpt-6.2-astra';
const historyModel = process.env.MODEL_HARD ?? 'gpt-6.3-astra';
const historyEffort = process.env.EFFORT_HARD ?? 'high';
const image = await readFile(path.join(root, 'public', 'paintings', `${id}.jpg`));
const metadata = JSON.parse(await readFile(path.join(root, 'public', 'paintings', `${id}.json`), 'utf8'));
const imageInput = { type: 'input_image', image_url: `data:image/jpeg;base64,${image.toString('base64')}` };
const object = properties => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const string = { type: 'string' };
const sceneSchema = object({
  hotspots: { type: 'array', items: object({ id: string, label: string, who_or_what: string, x: { type: 'number' }, y: { type: 'number' }, depth_hint: { type: 'string', enum: ['front', 'middle', 'back'] }, story: string, tour_order: { type: 'integer' } }) },
  mood: object({ time_of_day: string, weather: string, light_direction: string })
});
const historySchema = object({
  differences: { type: 'array', items: object({ id: string, topic: string, painting_shows: string, history_says: string, visual_change: { type: 'string', enum: ['night', 'sleet', 'fog', 'boat', 'flag', 'other'] }, hotspot_id: string, confidence: { type: 'string', enum: ['high', 'medium'] }, sources: { type: 'array', items: object({ title: string, url: string }) } }) },
  summary: string
});
async function analyze(name, schema, prompt, search = false) {
  const model = search ? historyModel : sceneModel;
  const effort = search ? historyEffort : 'high';
  console.log(`Starting ${name} with ${model} (${effort})`);
  const response = await client.responses.create({
    model,
    reasoning: { effort },
    ...(search && { tools: [{ type: 'web_search' }] }),
    input: [{ role: 'user', content: [imageInput, { type: 'input_text', text: prompt }] }],
    text: { format: { type: 'json_schema', name, strict: true, schema } },
  });
  console.log(`${name} usage (${response.model || model}, ${effort}): ${JSON.stringify(response.usage)}`);
  if (!response.output_text) throw new Error(`No ${name} returned. Response status: ${response.status}`);
  return JSON.parse(response.output_text);
}
const subjects = id === '11417'
  ? 'Include George Washington, the flag and its bearer, rowers, ice, other boats and the far shore.'
  : 'Choose the visually important people, objects and setting.';
const scene = await analyze('scene', sceneSchema, `
  Read this painting: ${metadata.title}, ${metadata.artist}, ${metadata.date}. ${subjects}
  Choose 6 to 8 distinct hotspots. Aim each at the figure torso or object center, with x,y
  normalized 0-1 from top-left. Give each a unique lowercase kebab-case ID and unique
  tour_order starting at 1. Write vivid, concrete stories of at most 40 words each.
  Avoid speculative identities or unsourced historical assertions. Use short labels.`);
if (scene.hotspots.length < 6 || scene.hotspots.length > 8 || scene.hotspots.some(h => h.story.trim().split(/\s+/).length > 40 || h.x < 0 || h.x > 1 || h.y < 0 || h.y > 1)) throw new Error('Scene failed count, story, or coordinate validation');
const out = path.join(root, 'public', 'data');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, `${id}-scene.json`), `${JSON.stringify(scene, null, 2)}\n`);
const historyPrompt = id === '11417'
  ? 'Compare this painting with the historical record of Washington’s crossing on 25-26 December 1776.'
  : `Compare the specific subject depicted in ${metadata.title} (${metadata.date}) with reliable historical records about that subject.`;
const history = await analyze('history', historySchema, `
  ${historyPrompt} The painting is by ${metadata.artist}. Search the web and read the pages.
  Prefer primary and institutional sources, especially Washington's papers on Founders Online,
  the National Park Service, Mount Vernon, the Library of Congress and The Met where relevant.
  Choose 3 to 6 strong differences, each with a concise topic and one short sentence per side.
  Include only differences directly supported by the linked pages. Use distinctive key terms
  from the historical evidence. For each, cite one or two publicly readable HTML pages with
  the exact deep link and a short title identifying the institution. Avoid PDFs, paywalls,
  homepages and search results. Distinguish documented facts from uncertainty.
  Write a summary of 50 words or less. Match hotspot_id to a relevant ID or use an empty string.
  Hotspots: ${scene.hotspots.map(h => h.id + ' (' + h.label + ')').join(', ')}.`, true);
if (history.differences.length < 3 || history.differences.length > 6 || history.differences.some(d => !d.sources.length)) throw new Error('History failed difference-count or source validation');
await writeFile(path.join(out, `${id}-history.json`), `${JSON.stringify(history, null, 2)}\n`);
