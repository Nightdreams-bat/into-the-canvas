import sharp from 'sharp';
import { grade, painting } from './grade.mjs';
import { edges, pixel } from './edges.mjs';

const N = 2048,
  width = 64,
  faces = {};
const out = 'public/panorama/11417/';
const smooth = (t) => t * t * (3 - 2 * t);
for (const name of ['nz', 'nx', 'pz', 'px', 'py', 'ny']) {
  const source = 'scripts/panorama/sources/' + name + '.webp';
  faces[name] = await grade(sharp(source).resize(N, N, { fit: 'fill' }));
}

// At the diorama's reference distance an image of height 2 spans 35 degrees.
// A cube side spans 90 degrees. Reinsert the museum image after grading.
const h = 2 * Math.round((N * Math.tan((35 * Math.PI) / 360)) / 2);
const w = 2 * Math.round((h * 1937) / 1135 / 2);
const original = await sharp(painting).resize(w, h, { fit: 'fill' }).raw().toBuffer();
// Carry low-frequency differences out into the new canvas. Only the
// outpainting receives this correction, so the museum pixels stay intact.
const clamp = (v, max = 255) => Math.max(0, Math.min(max, v));
const blur = (data, width, height, sigma) =>
  sharp(data, { raw: { width, height, channels: 3 } })
    .blur(sigma)
    .raw()
    .toBuffer();
const target = await blur(original, w, h, 12);
const background = await blur(faces.nz, N, N, 12);
for (let y = -260; y < h + 260; y++)
  for (let x = -260; x < w + 260; x++) {
    const u = clamp(x - 24, w - 49) + 24,
      v = clamp(y - 24, h - 49) + 24;
    const gain = 1 - smooth(clamp(Math.hypot(u - x, v - y) / 260, 1));
    const i = ((y + (N - h) / 2) * N + x + (N - w) / 2) * 3;
    const j = ((v + (N - h) / 2) * N + u + (N - w) / 2) * 3;
    for (let c = 0; c < 3; c++) {
      const diff = target[(v * w + u) * 3 + c] - background[j + c];
      faces.nz[i + c] = clamp(Math.round(faces.nz[i + c] + gain * diff));
    }
  }
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const d = Math.min(x, w - 1 - x, y, h - 1 - y);
    const amount = smooth(Math.min(1, Math.max(0, (d - 6) / 18)));
    const i = ((y + (N - h) / 2) * N + x + (N - w) / 2) * 3;
    for (let c = 0; c < 3; c++)
      faces.nz[i + c] = Math.round(
        faces.nz[i + c] * (1 - amount) + original[(y * w + x) * 3 + c] * amount,
      );
  }

// Balance broad changes of illumination first, particularly in the clouds.
const low = {};
for (const name in faces) low[name] = await blur(faces[name], N, N, 38);
for (const [a, sa, b, sb, reverse] of edges) {
  for (let i = 0; i < N; i++) {
    const j = reverse ? N - 1 - i : i;
    const p0 = pixel(sa, i, 0, N),
      q0 = pixel(sb, j, 0, N);
    for (let d = 0; d < 290; d++) {
      const p = pixel(sa, i, d, N),
        q = pixel(sb, j, d, N);
      const gain = 0.5 * (1 - smooth(d / 290));
      for (let c = 0; c < 3; c++) {
        const change = Math.round((low[b][q0 + c] - low[a][p0 + c]) * gain);
        faces[a][p + c] = clamp(faces[a][p + c] + change);
        faces[b][q + c] = clamp(faces[b][q + c] - change);
      }
    }
  }
}
// Extend each image into its neighbour by reflection. Cosine-like falloff
// gives the same colour at the shared boundary and zero slope at 64px.
for (const [a, sa, b, sb, reverse] of edges) {
  const A = faces[a],
    B = faces[b];
  for (let d = 0; d < width; d++) {
    const blend = 0.5 * (1 - smooth(d / width));
    for (let i = 0; i < N; i++) {
      const p = pixel(sa, i, d, N),
        q = pixel(sb, reverse ? N - 1 - i : i, d, N);
      for (let c = 0; c < 3; c++) {
        const delta = (B[q + c] - A[p + c]) * blend;
        A[p + c] = Math.round(A[p + c] + delta);
        B[q + c] = Math.round(B[q + c] - delta);
      }
    }
  }
}

for (const [name, data] of Object.entries(faces)) {
  const image = sharp(data, { raw: { width: N, height: N, channels: 3 } });
  await image
    .clone()
    .webp({ quality: 85 })
    .toFile(out + name + '.webp');
  await image
    .resize(512)
    .webp({ quality: 85 })
    .toFile(out + name + '-preview.webp');
}
