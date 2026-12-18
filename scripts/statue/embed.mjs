// Run from the repository root with node scripts/statue/embed.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { AutoProcessor, AutoTokenizer, CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection, env, RawImage } from '@huggingface/transformers';
import { names, unit, calibrate } from '../../src/statue/classify.js';

env.cacheDir = '.cache/models';
const model = 'Xenova/clip-vit-base-patch32';
const dtype = 'q4';
const tokenizer = await AutoTokenizer.from_pretrained(model);
const textModel = await CLIPTextModelWithProjection.from_pretrained(model, { dtype: 'q8' });
const processor = await AutoProcessor.from_pretrained(model);
const vision = await CLIPVisionModelWithProjection.from_pretrained(model, { dtype, session_options: { intraOpNumThreads: 2 } });
const classes = {};
const details = {
  washington: 'General George Washington in a tricorn hat riding a horse',
  napoleon: 'Emperor Napoleon I in a bicorne hat',
  'joan-of-arc': 'Jeanne d’Arc on horseback with a sword or flag',
  'prince-eugene': 'Prinz Eugen von Savoyen at Heldenplatz in Vienna',
};
for (const [id, name] of Object.entries(names)) {
  const prompts = id === 'unknown'
    ? ['a statue of a person', 'a bronze monument to a historical figure', 'a sculpture in a park']
    : ['a bronze statue of ', 'a photograph of a statue of ', 'an equestrian statue of ',
       'a marble sculpture of '].map(p => p + name).concat('a monument to ' + details[id]);
  const { text_embeds } = await textModel(tokenizer(prompts, { padding: true, truncation: true }));
  const rows = text_embeds.tolist().map(unit);
  const text = unit(rows[0].map((_, i) => rows.reduce((sum, r) => sum + r[i], 0)));
  const dir = 'public/leaders/' + id + '/refs/';
  const photos = [];
  for (const {file, split} of JSON.parse(await readFile(dir + 'LICENSES.json'))) {
    if (split !== 'reference') continue;
    const image = await RawImage.read(dir + file);
    const size = Math.round(Math.min(image.width, image.height) * 0.62);
    // Include the upper part of a tall monument, and off-center subjects
    // in wide views. Each photo still contributes at most one neighbor.
    const views = [image, await image.center_crop(size, size)];
    const { width, height } = image;
    const edge = Math.min(width, height);
    if (width > height) {
      views.push(await image.crop([0, 0, edge-1, edge-1]),
        await image.crop([width-edge, 0, width-1, edge-1]));
    } else {
      views.push(await image.crop([0, 0, edge-1, edge-1]));
    }
    const { image_embeds } = await vision(await processor(views.map(view => view.rgb())));
    photos.push(image_embeds.tolist().map(unit));
  }
  classes[id] = { photos, text };
  console.log(id, photos.length);
}
await vision.dispose();
await textModel.dispose();
const calibration = calibrate(classes);
console.log(calibration);
await writeFile('public/leaders/embeddings.json', JSON.stringify({ model, dtype, calibration, classes },
  (_, v) => typeof v === 'number' ? +v.toFixed(6) : v));
