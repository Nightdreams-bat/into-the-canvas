import 'dotenv/config';
import OpenAI from 'openai';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is required in .env to analyze a painting');
const client = new OpenAI();
const model = process.env.MODEL ?? 'gpt-6.2-astra';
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
const response = await client.responses.create({ model, reasoning: { effort: 'high' }, input: [{ role: 'user', content: [imageInput, { type: 'input_text', text: `Read this painting: ${metadata.title}, ${metadata.artist}, ${metadata.date}. Return 6 to 8 visually relevant hotspots centered on the important people and objects in this specific painting. x,y are normalized 0-1 from top-left. Stories are at most 40 words. Use lowercase kebab-case IDs.` }] }], text: { format: { type: 'json_schema', name: 'scene', strict: true, schema: sceneSchema } } });
const scene = JSON.parse(response.output_text);
if (scene.hotspots.length < 6 || scene.hotspots.length > 8 || scene.hotspots.some(h => h.story.trim().split(/\s+/).length > 40 || h.x < 0 || h.x > 1 || h.y < 0 || h.y > 1)) throw new Error('Scene failed count, story, or coordinate validation');
const out = path.join(root, 'public', 'data');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, `${id}-scene.json`), `${JSON.stringify(scene, null, 2)}\n`);
const historyPrompt = id === '11417'
  ? 'Compare this painting with the historical record of Washington’s crossing on 25-26 December 1776.'
  : `Compare the specific subject depicted in ${metadata.title} (${metadata.date}) with reliable historical records about that subject.`;
const historyResponse = await client.responses.create({ model, reasoning: { effort: 'high' }, tools: [{ type: 'web_search' }], input: [{ role: 'user', content: [imageInput, { type: 'input_text', text: `${historyPrompt} The painting is by ${metadata.artist}. Prefer primary and institutional sources. Return 3 to 6 differences only when a source supports the claim. Include at least one real source URL for each. Do not invent facts or URLs. hotspot_id must match one of these or be empty: ${scene.hotspots.map(h => h.id).join(', ')}` }] }], text: { format: { type: 'json_schema', name: 'history', strict: true, schema: historySchema } } });
const history = JSON.parse(historyResponse.output_text);
if (history.differences.length < 3 || history.differences.length > 6 || history.differences.some(d => !d.sources.length)) throw new Error('History failed difference-count or source validation');
await writeFile(path.join(out, `${id}-history.json`), `${JSON.stringify(history, null, 2)}\n`);
console.log(`Scene usage: ${JSON.stringify(response.usage ?? {})}`);
console.log(`History usage: ${JSON.stringify(historyResponse.usage ?? {})}`);
