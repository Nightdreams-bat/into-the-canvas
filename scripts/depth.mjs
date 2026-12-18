import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { pipeline } from '@huggingface/transformers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
const imagePath = path.join(root, 'public', 'paintings', `${id}.jpg`);
const estimator = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small');
const result = await estimator(imagePath);
const depth = result.depth ?? result[0]?.depth;
if (!depth?.data || !depth.width || !depth.height) throw new Error('Depth model returned no usable depth map');
const outPath = path.join(root, 'public', 'paintings', `${id}-depth.png`);
await sharp(Buffer.from(depth.data), { raw: { width: depth.width, height: depth.height, channels: depth.channels ?? 1 } })
  .normalize().toColourspace('b-w').png().toFile(outPath);
console.log(`Wrote ${outPath} (${depth.width}x${depth.height}, grayscale 8-bit)`);
