import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const checks = [];
const errors = [];
function check(name, pass, detail = '') {
  checks.push({ name, pass, detail });
  console.log((pass ? 'PASS ' : 'FAIL ') + name, detail);
}

let server;
let browser;
try {
  let baseURL = process.env.BASE_URL;
  if (!baseURL) {
    server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
    await server.listen();
    baseURL = server.resolvedUrls.local[0];
  }
  try {
    browser = await chromium.launch();
  } catch {
    browser = await chromium.launch({ channel: 'chrome' });
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  // Read the actual WebGL frame before compositing. Labels, card transitions,
  // and marker pulses must never count as camera movement or a lighting change.
  async function pixels() {
    return page.locator('canvas.stage-canvas').evaluate(canvas => new Promise(resolve => {
      requestAnimationFrame(() => {
        const sample = document.createElement('canvas');
        sample.width = 256;
        sample.height = 144;
        const ctx = sample.getContext('2d');
        ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
        const data = ctx.getImageData(0, 0, sample.width, sample.height).data;
        // Locate the opaque artwork independently of the camera. Exclude its
        // gilded rails and the transparent area reserved for the side panel.
        let left = sample.width, top = sample.height, right = 0, bottom = 0;
        for (let y = 0; y < sample.height; y++) {
          for (let x = 0; x < sample.width; x++) {
            if (data[(y * sample.width + x) * 4 + 3] < 240) continue;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
        const values = [];
        const dx = Math.ceil((right - left) * 0.055);
        const dy = Math.ceil((bottom - top) * 0.055);
        for (let y = top + dy; y <= bottom - dy; y++) {
          for (let x = left + dx; x <= right - dx; x++) {
            const i = (y * sample.width + x) * 4;
            values.push(Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]));
          }
        }
        const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
        const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
        resolve({ mean, variance, values, frameAspect: (right - left) / (bottom - top),
          frameRight: (right + 1) * canvas.clientWidth / sample.width });
      });
    }));
  }

  await mkdir('tests/shots', { recursive: true });
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Step inside' }).click();
  const enteredAt = Date.now();
  await page.mouse.move(640, 360);
  await page.waitForTimeout(6300);
  const day = await pixels();
  const dayShot = await page.screenshot({ path: 'tests/shots/painting.png' });
  check('Canvas variance', day.variance > 90, day.variance.toFixed(2));
  await page.mouse.move(180, 130);
  await page.waitForTimeout(1000);
  const left = await pixels();
  await page.mouse.move(1110, 580);
  await page.waitForTimeout(1000);
  const right = await pixels();
  const delta = left.values.reduce((sum, v, i) => sum + Math.abs(v - right.values[i]), 0) / left.values.length;
  check('Parallax', delta > 0.3, 'Mean absolute pixel change ' + delta.toFixed(2));

  await page.getByRole('button', { name: 'Show Reality' }).click();
  await page.mouse.move(640, 360);
  await page.waitForTimeout(2800);
  const night = await pixels();
  const panel = await page.locator('.reality-panel').boundingBox();
  const gap = panel.x - night.frameRight;
  const nightShot = await page.screenshot({ path: 'tests/shots/reality.png' });
  const report = await page.evaluate(async () => (await fetch('/data/11417-sources-report.json')).json());
  const allowed = new Set(report.differences.filter(d => d.verified === true)
    .flatMap(d => d.sources.filter(s => s.verified === true).map(s => d.id + ' ' + new URL(s.url).href)));
  const shown = await page.locator('.reality-panel [data-difference-id] a').evaluateAll(links => links.map(a => ({
    key: a.closest('[data-difference-id]').dataset.differenceId + ' ' + a.href,
    target: a.target,
  })));
  const verified = shown.length > 0 && shown.every(link => allowed.has(link.key) && link.target === '_blank');
  check('Source links match verified claims', verified && allowed.size === new Set(shown.map(link => link.key)).size,
    shown.length + ' rendered, ' + allowed.size + ' verified');

  await page.getByRole('button', { name: 'Show Painting' }).click();
  await page.mouse.move(640, 360);
  await page.waitForTimeout(2800);
  const restored = await pixels();
  const drop = 1 - night.mean / day.mean;
  const drift = Math.abs(restored.mean / day.mean - 1);
  check('Lighting and restoration', drop >= 0.4 && drift <= 0.05,
    [day, night, restored].map(frame => frame.mean.toFixed(2)).join(' → ') +
    ' (' + (drop * 100).toFixed(2) + '% darker, ' + (drift * 100).toFixed(2) + '% drift)');

  const intervals = await page.evaluate(() => new Promise(resolve => {
    const times = [];
    function tick(now) {
      times.push(now);
      if (now - times[0] >= 3000) resolve(times);
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  const deltas = intervals.slice(1).map((t, i) => t - intervals[i]).sort((a, b) => a - b);
  const middle = Math.floor(deltas.length / 2);
  const median = (deltas[middle] + deltas[Math.floor((deltas.length - 1) / 2)]) / 2;
  check('Median frame time at 1280×720', median <= 20, median.toFixed(2) + ' ms over ' + deltas.length + ' frames');
  check('Both screenshots saved with the frame clear of the panel',
    dayShot.length > 0 && nightShot.length > 0 && !dayShot.equals(nightShot) && gap >= 24,
    gap.toFixed(1) + ' px clearance');
  // Paste a portrait detail from the public-domain original. Its aspect ratio
  // lets us check the actual WebGL output independently of the upload message.
  await page.waitForTimeout(Math.max(0, 30000 - (Date.now() - enteredAt)));
  const started = Date.now();
  await page.evaluate(async () => {
    const image = new Image();
    image.src = '/paintings/11417-hd.jpg';
    await image.decode();
    const crop = document.createElement('canvas');
    crop.width = 700;
    crop.height = 840;
    crop.getContext('2d').drawImage(image, 548, 105, 700, 840, 0, 0, 700, 840);
    const blob = await new Promise(resolve => crop.toBlob(resolve));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([blob], 'portrait.png', { type: 'image/png' }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData }));
  });
  await page.waitForFunction(() => document.querySelector('.is-upload') ||
    document.querySelector('.upload-dialog [role=alert]')?.textContent, null, { timeout: 120000 });
  const uploadMs = Date.now() - started;
  const uploaded = await pixels();
  const upload = await page.locator('.model-status').evaluate(node => ({ ...node.dataset }));
  const uploadError = await page.locator('.upload-dialog [role=alert]').textContent();
  const hidden = await page.locator('.hotspot:visible, .reality-panel:visible, .button-quiet:visible').count() === 0;
  await page.screenshot({ path: 'tests/shots/upload-app.png' });
  check('Paste switches to a local 3D portrait within 5 seconds', !uploadError && hidden &&
    uploaded.frameAspect < 1 && uploaded.variance > 90 && uploadMs <= 5000,
    uploadError || [upload.device, upload.dtype, uploadMs + ' ms'].join(' '));
  check('Page ran without console errors', errors.length === 0, errors.join(' | '));
  const result = { checked_at: new Date().toISOString(), checks, frame_time_ms: median,
    upload: { ...upload, ms: uploadMs }, kept: report.kept, dropped: report.dropped };
  await writeFile('tests/judge-results.json', JSON.stringify(result, null, 2) + '\n');
  if (checks.some(c => !c.pass)) process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
