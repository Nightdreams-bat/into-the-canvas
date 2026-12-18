// Run with node tests/reveal.mjs. Use full Chromium so WebGL can use the local GPU.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const failures = [], errors = [];
function check(label, pass, details) {
  console.log(pass ? 'PASS' : 'FAIL', label, details);
  if (!pass) failures.push(label);
}
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chromium' })
    .catch(() => chromium.launch({ channel: 'chrome' }));
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference',
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.goto(server.resolvedUrls.local[0] + 'reveal-demo.html');
  await page.waitForFunction(() => window.demo);
  const stats = await page.evaluate(() => window.demo.stats);
  check('painting distance field', Math.max(stats.width, stats.height) === 256, stats);

  const wall = await page.evaluate(async () => {
    const { computeDistanceField } = await import('/src/reveal/index.js');
    const n = 129, data = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) data[y * n + 80] = 255;
    const depth = { data, width: n, height: n };
    const field = await computeDistanceField({ depth, origin: { x: .5, y: .5 } });
    const read = ({ pixels }, x, y = 64) => {
      const i = 4 * (y * n + x);
      return (256 * pixels[i] + pixels[i + 1]) / 65535;
    };
    const mask = new Float32Array(n * n);
    for (let y = 32; y <= 96; y++) mask[y * n + 54] = 1;
    const seeded = await computeDistanceField({ depth, seedMask: { ...depth, data: mask } });
    return {
      open: read(field, 24), behind: read(field, 104), origin: read(field, 64),
      head: read(seeded, 54, 32), feet: read(seeded, 54, 96), outside: read(seeded, 64),
    };
  });
  check('arrival at 40 px, normalized and scaled to 3.5 s before shader noise',
    wall.origin === 0 && wall.open > 0 && wall.behind > wall.open,
    { ...wall, openSeconds: 3.5 * wall.open, behindSeconds: 3.5 * wall.behind });
  check('silhouette seeds both ends', wall.head === 0 && wall.feet === 0 && wall.outside > 0, wall);

  await mkdir('tests/shots', { recursive: true });
  for (const percent of [0, 30, 60, 100]) {
    await page.locator('input').evaluate((slider, percent) => {
      slider.value = 10 * percent;
      slider.dispatchEvent(new Event('input'));
    }, percent);
    await page.screenshot({ path: 'tests/shots/reveal-' + percent + '.png' });
  }

  const playback = await page.evaluate(async () => {
    const { renderer, reveal } = window.demo;
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    const times = [];
    // Sample animation frames during actual play without synchronous readbacks.
    await new Promise(resolve => {
      let frame, last;
      function record(t) {
        if (last !== undefined) times.push(t - last);
        last = t;
        frame = requestAnimationFrame(record);
      }
      reveal.play({ onDone() { cancelAnimationFrame(frame); resolve(); } });
      frame = requestAnimationFrame(record);
    });
    times.sort((a, b) => a - b);
    return { gpu, frames: times.length, median: times[Math.floor(times.length / 2)],
      width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
  });
  check('median frame interval <= 16.7 ms at 1440 x 900',
    playback.width === 1440 && playback.height === 900 && playback.median <= 16.70001, playback);

  // The new seed should be in color while Washington is still gray.
  await page.mouse.click(220, 150);
  await page.waitForFunction(() => {
    const value = Number(document.querySelector('input').value);
    return value > 0 && value < 1000;
  });
  const reseed = await page.evaluate(() => {
    window.demo.reveal.setProgress(.12);
    const gl = window.demo.renderer.getContext();
    function chroma(x, y) {
      const rgba = new Uint8Array(4);
      gl.readPixels(x, 899 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return Math.abs(rgba[0] - rgba[2]);
    }
    return { click: chroma(220, 150), initial: chroma(600, 342) };
  });
  check('click moves the origin', reseed.click > 3 && reseed.initial === 0, reseed);

  const coverage = await page.evaluate(async () => {
    await window.demo.mount(undefined, { debugMask: true });
    const { renderer, reveal } = window.demo;
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const frame = new Uint8Array(w * h * 4), previous = new Uint8Array(w * h);
    let backwards = 0;
    const samples = {};
    for (let i = 0; i <= 40; i++) {
      reveal.setProgress(i / 40);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      let covered = 0;
      for (let j = 0; j < previous.length; j++) {
        const red = frame[4 * j];
        if (red < previous[j]) backwards++;
        previous[j] = red;
        if (red >= 188) covered++; // 50% linear intensity in sRGB
      }
      if (i % 10 === 0) samples[i / 40] = 100 * covered / (w * h);
    }
    return { samples, backwards, minEnd: previous.reduce((min, v) => Math.min(min, v), 255) };
  });
  check('per-pixel monotonic coverage (%) over 41 frames',
    !coverage.backwards && coverage.samples[0] === 0 && coverage.minEnd === 255, coverage);

  const phase = await page.evaluate(async () => {
    const { createWorldReveal } = await import('/src/reveal/index.js');
    const { renderer, THREE } = window.demo;
    window.demo.reveal.dispose();
    const baseline = renderer.info.memory.textures;
    const gl = renderer.getContext();
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 100;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'blue';
    ctx.fillRect(0, 0, 160, 50);
    ctx.fillStyle = 'lime';
    ctx.fillRect(0, 50, 160, 50);
    const from = await createImageBitmap(canvas);
    ctx.fillStyle = 'red';
    ctx.fillRect(0, 0, 160, 100);
    const depth = { width: 160, height: 100, data: new Uint8Array(16000) };
    const seedMask = { ...depth, data: depth.data.slice() };
    for (let y = 10; y < 90; y++) seedMask.data.fill(255, 160 * y + 60, 160 * y + 100);
    const reveal = createWorldReveal({ THREE, renderer, from, to: canvas, depth, seedMask,
      options: { stoneToLife: true, pushIn: true } });
    await reveal.ready;
    const read = (x, y) => {
      const pixel = new Uint8Array(4);
      gl.readPixels(x, 899 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel.slice(0, 3)];
    };
    reveal.setProgress(.4 / 3.5);
    const head = read(720, 225), feet = read(720, 675);
    const sky = read(100, 225), ground = read(100, 675);
    reveal.setProgress(.8 / 3.5);
    const alive = read(720, 225);
    reveal.setProgress(1);
    const end = read(100, 225);
    reveal.dispose();
    from.close();
    return { head, feet, sky, ground, alive, end, leaked: renderer.info.memory.textures - baseline };
  });
  check('bitmap orientation and stone phase from feet to head in 0.8 s',
    phase.sky[2] === 255 && phase.ground[1] === 255 && phase.head[1] > 50 &&
    phase.feet[0] === 255 && phase.alive[0] === 255 && phase.end[0] === 255 && !phase.leaked, phase);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.evaluate(async () => {
    const stats = await window.demo.mount();
    const start = performance.now();
    await new Promise(onDone => window.demo.reveal.play({ onDone }));
    return { ms: performance.now() - start, workerMs: stats.workerMs };
  });
  check('reduced motion 0.4 s crossfade', reduced.ms >= 380 && reduced.ms < 600 && !reduced.workerMs, reduced);
  check('browser errors', !errors.length, errors);
} finally {
  await browser?.close();
  await server.close();
}
if (failures.length) throw Error(failures.join(', '));
