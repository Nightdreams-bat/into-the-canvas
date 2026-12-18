import AxeBuilder from '@axe-core/playwright';
import { chapters } from '../src/chapters.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const checks = [];
const errors = [];
const functional = process.argv.includes('--functional');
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
  // Match the demo recorder. Headless shell can force CPU rendering even
  // when the installed Chrome supports WebGPU.
  browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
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

  async function checkPanorama(button, name) {
    await button.click();
    const view = page.locator('.look-around');
    await view.locator('.look-pin:visible').first().waitFor();
    const caption = await view.locator('footer').innerText();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await view.waitFor({ state: 'hidden' });
    check('Look around via ' + name, caption.includes('imagined from the historical record') &&
      await page.locator('.look-button').isVisible() && !await page.locator('.chapter').isVisible());
  }

  await mkdir('tests/shots', { recursive: true });
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.locator('.entrance a[href="#painting"]').click();
  await page.locator('.intro-ready').waitFor();
  await page.locator('.intro-upload').click();
  await page.getByRole('button', { name: 'Close upload' }).click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('.chapter h2').waitFor();
  check('Intro begins with Washington', await page.locator('.chapter h2').innerText() === chapters.washington.title &&
    !await page.locator('.intro').count());
  await page.keyboard.press('Escape');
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
  await contrast('reality');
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

  await checkPanorama(page.locator('.look-button'), 'Reality');
  await page.getByRole('button', { name: 'Show Painting' }).click();
  await page.mouse.move(640, 360);
  await page.waitForTimeout(2800);
  const restored = await pixels();
  const drop = 1 - night.mean / day.mean;
  const drift = Math.abs(restored.mean / day.mean - 1);
  check('Lighting and restoration', drop >= 0.4 && drift <= 0.05,
    [day, night, restored].map(frame => frame.mean.toFixed(2)).join(' → ') +
    ' (' + (drop * 100).toFixed(2) + '% darker, ' + (drift * 100).toFixed(2) + '% drift)');

  let median;
  if (!functional) {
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
    median = (deltas[middle] + deltas[Math.floor((deltas.length - 1) / 2)]) / 2;
    check('Median frame time at 1280x720', median <= 20, median.toFixed(2) + ' ms over ' + deltas.length + ' frames');
  }
  check('Both screenshots saved with the frame clear of the panel',
    dayShot.length > 0 && nightShot.length > 0 && !dayShot.equals(nightShot) && gap >= 24,
    gap.toFixed(1) + ' px clearance');
  // Measure the artwork independently of the DOM text. The projected hotspot
  // follows the camera. The sampling ellipse uses the chapter's authored radii.
  async function spotlight(id) {
    return page.locator('canvas.stage-canvas').evaluate((canvas, { id, radius }) => new Promise(resolve => {
      requestAnimationFrame(() => {
        const marker = document.querySelector('[data-hotspot-id="' + id + '"]');
        const cx = parseFloat(marker.style.left) * canvas.width / 100;
        const cy = parseFloat(marker.style.top) * canvas.height / 100;
        const scratch = document.createElement('canvas');
        const w = scratch.width = canvas.width;
        const h = scratch.height = canvas.height;
        const ctx = scratch.getContext('2d');
        ctx.drawImage(canvas, 0, 0);
        const data = ctx.getImageData(0, 0, w, h).data;
        // The frame is opaque, with a rail 3.6% of artwork height on each edge.
        let x = 0, y = 0;
        while (x < w && data[4 * (Math.floor(h/2) * w + x) + 3] < 240) x++;
        while (y < h && data[4 * (y * w + Math.floor(w/2)) + 3] < 240) y++;
        const height = Math.round((h - 2 * y - 20) / 1.072);
        const width = Math.round(w - 2 * x - .072 * height);
        x = Math.round((w - width) / 2);
        y = Math.round((h - height - 20) / 2);
        const sum = [0, 0], n = [0, 0];
        for (let j = y + 2; j < y + height - 2; j++) {
          for (let i = x + 2; i < x + width - 2; i++) {
            const offset = (j * w + i) * 4;
            const inside = Number(((i-cx)/(radius[0]*width))**2 + ((j-cy)/(radius[1]*height))**2 <= 1);
            sum[inside] += .2126*data[offset] + .7152*data[offset+1] + .0722*data[offset+2];
            n[inside]++;
          }
        }
        resolve((sum[1]/n[1]) / (sum[0]/n[0]));
      });
    }), { id, radius: chapters[id].radius });
  }

  const references = await page.evaluate(async () => {
    const scene = await (await fetch('/data/11417-scene.json')).json();
    const history = await (await fetch('/data/11417-history.json')).json();
    return {
      ids: scene.hotspots.sort((a,b) => a.tour_order-b.tour_order).map(s => s.id),
      sources: {
        ...Object.fromEntries(scene.hotspots.map(s => ['11417-scene.json#' + s.id, s])),
        ...Object.fromEntries(history.differences.filter(d => d.verified).map(d => ['11417-history.json#' + d.id, d])),
      },
    };
  });

  async function measure() {
    return page.locator('.chapter').evaluate((chapter, sources) => {
      const px = node => parseFloat(getComputedStyle(node).fontSize);
      const body = [...chapter.querySelectorAll('p, blockquote')];
      const lines = body.reduce((n, node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return n + range.getClientRects().length;
      }, 0);
      const visible = [...document.querySelectorAll('.stage *')].filter(el =>
        el.checkVisibility({ visibilityProperty: true }) && [...el.childNodes].some(n =>
          n.nodeType === Node.TEXT_NODE && n.textContent.trim()));
      const linked = [...chapter.querySelectorAll('h2, p, blockquote, a')].every(node => {
        const record = sources[node.dataset.source];
        if (!record) return false;
        if (node.matches('blockquote')) return record.sources.some(s =>
          s.verified && s.quote === node.textContent.slice(1,-1) && s.url === chapter.querySelector('a').href);
        return true;
      });
      return { title: px(chapter.querySelector('h2')), body: Math.min(...body.map(px)),
        minimum: Math.min(...visible.map(px)), lines, linked, fits: chapter.scrollHeight <= chapter.clientHeight + 1 };
    }, references.sources);
  }

  async function contrast(name) {
    const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    check('Axe contrast ' + name, !violations.length, violations.flatMap(v => v.nodes.map(n => n.target)).join(', '));
  }
  await contrast('gallery');
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const mobile = width === 390;
    const steps = [];
    await page.locator('.button-quiet').click();
    for (const [i, id] of references.ids.entries()) {
      if (i) await page.keyboard.press('ArrowRight');
      await page.locator('.chapter-steps button').nth(i).and(page.locator('[aria-current=step]')).waitFor();
      await page.waitForTimeout(mobile && i ? 100 : 1500);
      if (!mobile) {
        const ratio = await spotlight(id);
        check('Spotlight ' + id, ratio >= 3, ratio.toFixed(2) + '×');
      }
      if (!mobile || !i) await page.screenshot({path: 'tests/shots/chapter-' + (i+1) + (mobile ? '-mobile' : '') + '.png'});
      if (!i) await contrast('chapter ' + width);
      steps.push(await measure());
      const slider = page.getByRole('slider');
      if (!mobile && !i) {
        await slider.fill('50');
        await page.waitForTimeout(120);
        await page.screenshot({path: 'tests/shots/wipe.png'});
      }
      await slider.fill('100');
      await page.locator('.chapter blockquote').waitFor();
      steps.push(await measure());
      await page.locator('.closer').click();
      steps.push(await measure());
    }
    const min = key => Math.min(...steps.map(step => step[key]));
    const lines = Math.max(...steps.map(s => s.lines));
    check('Chapter type ' + width, min('title') >= (mobile ? 36 : 56) && min('body') >= (mobile ? 19 : 24),
      'title ' + min('title') + 'px, body ' + min('body') + 'px, smallest UI ' + min('minimum') + 'px');
    check('Line boxes ' + width, lines <= 3 && steps.every(s => s.lines && s.fits),
      lines + ' max, problem steps ' + steps.flatMap((s,i) => s.lines > 3 || !s.fits ? [i] : []).join(','));
    check('Verified fact references ' + width, steps.every(s => s.linked), steps.length + ' steps');
    await page.keyboard.press('ArrowLeft');
    await page.locator('.chapter-steps button').nth(6).and(page.locator('[aria-current=step]')).waitFor();
    if (!mobile) {
      await page.keyboard.press('ArrowRight');
      await checkPanorama(page.getByRole('button', {name:'Step into the boat'}), 'Chapter VIII');
    } else await page.keyboard.press('Escape');
    await page.locator('.chapter').waitFor({state:'hidden'});
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(1400);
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
  await writeFile(functional ? 'tests/judge-functional.json' : 'tests/judge-results.json', JSON.stringify(result, null, 2) + '\n');
  if (checks.some(c => !c.pass)) process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
