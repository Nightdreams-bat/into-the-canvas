// Build grey masks for the image editor. Save its results in .cache as <face>-raw.png.
import sharp from 'sharp';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
mkdirSync(new URL('.cache/', import.meta.url), { recursive: true });
process.chdir(fileURLToPath(new URL('.cache/', import.meta.url)));
const face = process.argv[2];
const layers = [];
const size =
  face === 'front' ? 1024 : face === 'ny' || face === 'py' ? 1536 : face === 'px' ? 1536 : 1280;
const height = ['ny', 'py'].includes(face) ? size : 1024;
async function strip(name, edge, left, top, angle = 0) {
  const horizontal = ['top', 'bottom'].includes(edge);
  const raw = name + '-raw.png';
  const buffer = await sharp(existsSync(raw) ? raw : '../sources/' + name + '.webp')
    .resize(1024, 1024, { fit: 'fill' })
    .extract({
      left: edge === 'right' ? 768 : 0,
      top: edge === 'bottom' ? 768 : 0,
      width: horizontal ? 1024 : 256,
      height: horizontal ? 256 : 1024,
    })
    .png()
    .toBuffer();
  layers.push({ input: await sharp(buffer).rotate(angle).png().toBuffer(), left, top });
}
if (face === 'front')
  layers.push({
    input: await sharp('../../../public/paintings/11417-hd.jpg').resize(560, 326).png().toBuffer(),
    left: 232,
    top: 349,
  });
if (face === 'nx') await strip('nz', 'left', 1024, 0);
if (face === 'pz') await strip('nx', 'left', 1024, 0);
if (face === 'px') {
  await strip('nz', 'right', 0, 0);
  await strip('pz', 'left', 1280, 0);
}
if (height === 1536) {
  const sky = face === 'py',
    edge = sky ? 'top' : 'bottom';
  await strip('nz', edge, 256, sky ? 1280 : 0);
  await strip('pz', edge, 256, sky ? 0 : 1280, 180);
  await strip('px', edge, 1280, 256, sky ? -90 : 90);
  await strip('nx', edge, 0, 256, sky ? 90 : -90);
}
await sharp({ create: { width: size, height, channels: 3, background: '#93928b' } })
  .composite(layers)
  .png()
  .toFile(face + '.png');
