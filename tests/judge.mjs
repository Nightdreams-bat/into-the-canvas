import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:5173';
let server;
if (!process.env.BASE_URL) {
  server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1'], { stdio: 'ignore', shell: true });
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try { if ((await fetch(baseURL)).ok) break; } catch { /* wait for Vite */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  try { await fetch(baseURL); } catch { server.kill(); throw new Error('Vite did not start within 30 seconds'); }
}
let browser;
try {
  browser = await chromium.launch({ headless: true });
} catch {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
}
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
const checks = [];
const check = (name, pass, detail = '') => { checks.push({ name, pass: Boolean(pass), detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
async function sampleCanvas() {
  // Element screenshots are captured after a paint and remain valid for WebGL canvases.
  const png = await page.locator('canvas').screenshot();
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let sum = 0, sumSq = 0, count = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const lum = .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
    sum += lum; sumSq += lum * lum; count++;
  }
  return { mean: sum / count, variance: sumSq / count - (sum / count) ** 2, png };
}
try {
  await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('canvas');
  await page.waitForTimeout(500);
  check('Page loads without console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.getByRole('button', { name: 'Step inside' }).click();
  await page.waitForTimeout(6200);
  const painting = await sampleCanvas();
  check('Canvas is not blank', painting.variance > 90, `pixel variance ${painting.variance.toFixed(1)}`);
  await mkdir('tests/shots', { recursive: true });
  await page.screenshot({ path: 'tests/shots/painting.png' });
  await page.mouse.move(260, 240); await page.waitForTimeout(400);
  const moved = (await sampleCanvas()).png;
  await page.mouse.move(1050, 500); await page.waitForTimeout(400);
  const movedAgain = (await sampleCanvas()).png;
  const frameDifference = await sharp(moved).composite([{ input: movedAgain, blend: 'difference' }]).stats();
  const changed = frameDifference.channels.slice(0, 3).some((channel) => channel.mean > 0.3);
  check('Mouse movement changes frame', changed, 'compared isolated canvas captures at two pointer positions');
  await page.getByRole('button', { name: 'Show Reality' }).click();
  await page.waitForTimeout(2700);
  const reality = await sampleCanvas();
  await page.screenshot({ path: 'tests/shots/reality.png' });
  check('Reality lowers mean luminance by at least 40%', reality.mean <= painting.mean * .6, `${painting.mean.toFixed(1)} → ${reality.mean.toFixed(1)}`);
  await page.getByRole('button', { name: 'Show Painting' }).click();
  await page.waitForTimeout(2700);
  const restored = await sampleCanvas();
  const restoreDelta = Math.abs(restored.mean - painting.mean) / Math.max(painting.mean, 1);
  check('Painting toggle restores luminance within 5%', restoreDelta <= .05, `${(restoreDelta * 100).toFixed(1)}% difference`);
  const report = await page.evaluate(async () => {
    try { const r = await fetch('/data/11417-sources-report.json'); return r.ok ? r.json() : null; }
    catch { return null; }
  });
  const sourceRows = (report?.differences || []).flatMap((d) => (d.sources || []).filter((s) => s.verified === true).map((s) => ({ id: d.id, url: s.url })));
  const allowed = new Set(sourceRows.map((s) => `${s.id}\n${s.url}`));
  const shown = await page.locator('.source-links a').evaluateAll((as) => as.map((a) => ({ id: a.dataset.differenceId, url: a.href })));
  const linksValid = shown.length > 0 && shown.every((s) => allowed.has(`${s.id}\n${s.url}`));
  check('Rendered source links match verified per-difference report rows', linksValid, `${shown.length} rendered / ${sourceRows.length} verified in report`);
  const intervals = await page.evaluate(() => new Promise((resolve) => {
    const times = []; const start = performance.now();
    function tick(now) { times.push(now); if (now - start >= 3000) resolve(times); else requestAnimationFrame(tick); }
    requestAnimationFrame(tick);
  }));
  const deltas = intervals.slice(1).map((t, i) => t - intervals[i]).sort((a, b) => a - b);
  const medianFrame = deltas[Math.floor(deltas.length / 2)] || Infinity;
  check('Median frame time under 20 ms over 3 s', medianFrame < 20, `${medianFrame.toFixed(2)} ms/frame`);
  await writeFile('tests/judge-results.json', JSON.stringify({ checked_at: new Date().toISOString(), checks, frame_time_ms: medianFrame, kept: report?.kept ?? null, dropped: report?.dropped ?? null }, null, 2));
} catch (error) {
  check('Judge execution', false, error.message);
} finally {
  await browser.close();
  server?.kill();
}
if (checks.some((c) => !c.pass)) process.exitCode = 1;
