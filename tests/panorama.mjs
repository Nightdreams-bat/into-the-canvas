import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import sharp from 'sharp';
import { notes } from '../src/panorama/notes.js';
import { edges, pixel } from '../scripts/panorama/edges.mjs';

const N = 2048;
const file = (name) => 'public/panorama/11417/' + name + '.webp';
const failures = [];
function check(label, pass, value) {
  console.log(pass ? 'PASS' : 'FAIL', label, value);
  if (!pass) failures.push(label);
}

// CIEDE2000 with unit parametric factors, hue in degrees.
function delta(l1, a1, b1, l2, a2, b2) {
  const r = Math.PI / 180;
  const C = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)));
  const A = a1 * (1 + G),
    B = a2 * (1 + G);
  const c1 = Math.hypot(A, b1),
    c2 = Math.hypot(B, b2);
  const h1 = (Math.atan2(b1, A) / r + 360) % 360,
    h2 = (Math.atan2(b2, B) / r + 360) % 360;
  const c = (c1 + c2) / 2,
    l = (l1 + l2) / 2;
  const dh = !c1 || !c2 ? 0 : h2 - h1 > 180 ? h2 - h1 - 360 : h2 - h1 < -180 ? h2 - h1 + 360 : h2 - h1;
  const h =
    !c1 || !c2
      ? h1 + h2
      : Math.abs(h1 - h2) <= 180
        ? (h1 + h2) / 2
        : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
  const T =
    1 -
    0.17 * Math.cos((h - 30) * r) +
    0.24 * Math.cos(2 * h * r) +
    0.32 * Math.cos((3 * h + 6) * r) -
    0.2 * Math.cos((4 * h - 63) * r);
  const RT =
    -2 * Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)) * Math.sin(60 * r * Math.exp(-(((h - 275) / 25) ** 2)));
  const L = (l2 - l1) / (1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2));
  const D = (c2 - c1) / (1 + 0.045 * c);
  const H = (2 * Math.sqrt(c1 * c2) * Math.sin((dh * r) / 2)) / (1 + 0.015 * c * T);
  return Math.sqrt(L * L + D * D + H * H + RT * D * H);
}
check(
  'CIEDE2000 reference pair',
  Math.abs(delta(50, 2.6772, -79.7751, 50, 0, -82.7485) - 2.0425) < 0.0001,
  '2.0425',
);
const faces = {};
for (const name of ['nz', 'px', 'pz', 'nx', 'py', 'ny']) {
  const { data, info } = await sharp(file(name))
    .toColourspace('lab')
    .raw({ depth: 'float' })
    .toBuffer({ resolveWithObject: true });
  if (info.width !== N || info.height !== N) throw Error('Incorrect face size');
  faces[name] = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
}
for (const [a, sa, b, sb, reverse] of edges) {
  let sum = 0;
  const A = faces[a],
    B = faces[b];
  for (let i = 0; i < N; i++)
    for (let d = 0; d < 4; d++) {
      const p = pixel(sa, i, d, N),
        q = pixel(sb, reverse ? N - 1 - i : i, d, N);
      sum += delta(A[p], A[p + 1], A[p + 2], B[q], B[q + 1], B[q + 2]);
    }
  const mean = sum / (4 * N);
  check(a + sa + ' / ' + b + sb, mean < 6, mean.toFixed(3));
}

// Estimate the distant skyline from exposed strips at the sides. The
// middle of the image contains people, boats and flagpoles above the ridge.
function skyline(data) {
  // Snow is brighter than the sky in some directions. Find the strongest
  // sustained increase in lateral texture instead of a drop in brightness.
  const energy = new Float64Array(N);
  for (let y = 1; y < N; y++) {
    energy[y] = energy[y - 1];
    for (let i = 70; i < 216; i += 2)
      for (const x of [i, N - 1 - i]) {
        energy[y] += Math.abs(data[3 * (y * N + x)] - data[3 * (y * N + x + 8)]);
      }
  }
  let best = -Infinity,
    row;
  for (let y = Math.round(0.39 * N); y < 0.56 * N; y++) {
    const score = energy[y + 64] + energy[y - 64] - 2 * energy[y];
    if (score > best) {
      best = score;
      row = y;
    }
  }
  return row;
}
const rows = ['nz', 'px', 'pz', 'nx'].map((n) => skyline(faces[n]));
check('horizon nz px pz nx', Math.max(...rows) - Math.min(...rows) <= N * 0.03, rows);

// Mean local luminance SSIM, 8 × 8 windows over the entire 35° inset.
const height = 2 * Math.round((N * Math.tan((35 * Math.PI) / 360)) / 2);
const width = 2 * Math.round((height * 1937) / 1135 / 2);
const gray = (image) => image.greyscale().raw().toBuffer();
const a = await gray(sharp('public/paintings/11417-hd.jpg').resize(width, height, { fit: 'fill' }));
const b = await gray(
  sharp(file('nz')).extract({ left: (N - width) / 2, top: (N - height) / 2, width, height }),
);
let total = 0,
  count = 0;
for (let y = 0; y <= height - 8; y += 8)
  for (let x = 0; x <= width - 8; x += 8) {
    let u = 0,
      v = 0,
      m = 0,
      n = 0,
      c = 0;
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        const k = (y + j) * width + x + i;
        u += a[k] / 64;
        v += b[k] / 64;
        m += a[k] ** 2 / 64;
        n += b[k] ** 2 / 64;
        c += (a[k] * b[k]) / 64;
      }
    total +=
      ((2 * u * v + 6.5025) * (2 * (c - u * v) + 58.5225)) /
      ((u * u + v * v + 6.5025) * (m + n - u * u - v * v + 58.5225));
    count++;
  }
check('front SSIM', total / count >= 0.9, (total / count).toFixed(4));
const sources =
  (await readFile('public/data/11417-history.json', 'utf8')) +
  (await readFile('research/panorama-notes.md', 'utf8'));
for (const note of notes.filter((n) => n.status === 'Documented')) {
  check(note.label, sources.includes(note.url) && note.url.startsWith('https://'), note.url);
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text());
  });
  await page.goto(server.resolvedUrls.local[0] + 'panorama-demo.html');
  await page.locator('#start button').click();
  const pin = page.locator('.look-pin:visible');
  await pin.first().waitFor({ timeout: 15000 });
  await mkdir('tests/shots', { recursive: true });
  async function shot(id) {
    await page.waitForTimeout(100);
    await page.screenshot({ path: 'tests/shots/panorama-' + id + '.png' });
  }
  const turn = async (key, n) => {
    for (let i = 0; i < n; i++) await page.keyboard.press('Arrow' + key);
  };
  for (const yaw of [0, 90, 180, 270]) {
    if (yaw) await turn('Right', 18);
    await shot(yaw);
    await pin.first().click();
    await page.locator('article:visible a').waitFor();
    await page.locator('article button').click();
  }
  await turn('Right', 18);
  await turn('Up', 9);
  await shot('up');
  await turn('Down', 18);
  await shot('down');
  await turn('Up', 9);
  await page.locator('#night').click();
  await shot('reality');
  const median = await page.evaluate(async () => {
    const times = [];
    let prev;
    for (let i = 0; i < 101; i++) {
      const now = await new Promise(requestAnimationFrame);
      if (i) times.push(now - prev);
      prev = now;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    }
    return times.sort((a, b) => a - b)[50];
  });
  check('median ms during Reality rotation', median <= 20, median.toFixed(2));
  await page.keyboard.press('Escape');
  await page.locator('#start').waitFor();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator('#start button').click();
  await pin.first().waitFor();
  await page.mouse.move(110, 300);
  await page.mouse.down();
  await page.mouse.move(190, 300, { steps: 6 });
  await page.mouse.up();
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(100);
  const left = await pin.first().evaluate((el) => el.style.left);
  await page.waitForTimeout(250);
  check(
    'portrait reduced-motion drag settles immediately',
    left === (await pin.first().evaluate((el) => el.style.left)),
    left,
  );
  await page.keyboard.press('Escape');
  check('reduced-motion exit', await page.locator('#start').isVisible(), 'immediate');
  check('browser errors', !errors.length, errors);
} finally {
  await browser?.close();
  await server.close();
}
if (failures.length) throw Error(failures.join(', '));
