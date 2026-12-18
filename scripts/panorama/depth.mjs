import sharp from 'sharp';
import { pipeline } from '@huggingface/transformers';

const estimate = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', {
  device: 'cpu',
  dtype: 'fp32',
});
for (const face of ['nz', 'nx', 'pz', 'px', 'py', 'ny']) {
  const path = 'public/panorama/11417/' + face;
  const { depth } = await estimate(path + '.webp');
  const { width, height, channels, data } = depth;
  await sharp(Buffer.from(data), { raw: { width, height, channels } })
    .resize(512)
    .normalize()
    .greyscale()
    .webp({ quality: 90 })
    .toFile(path + '-depth.webp');
  console.log(face, width, height);
}
await estimate.dispose();
