// node tests/intro.mjs — build the isolated entry and measure the browser composite.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { build, preview } from 'vite';

const outDir = await mkdtemp(join(tmpdir(), 'intro-'));
const failures = [];
function check(pass, label, value) {
  console.log(pass ? 'PASS' : 'FAIL', label, value);
  if (!pass) failures.push(label);
}

// sRGB -> CIELAB (D65), CIE76 distance.
function lab(data, i) {
  const linear = x => x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
  const r = linear(data[i]/255), g = linear(data[i+1]/255), b = linear(data[i+2]/255);
  const f = x => x > .008856 ? Math.cbrt(x) : 7.787*x+16/116;
  const x = f((.4124564*r+.3575761*g+.1804375*b)/.95047);
  const y = f(.2126729*r+.7151522*g+.072175*b);
  const z = f((.0193339*r+.119192*g+.9503041*b)/1.08883);
  return [116*y-16, 500*(x-y), 200*(y-z)];
}

// Capture the real glyph placements so even overhanging serifs and kerned
// pairs are attributed to the correct letter, independent of the layout.
function recordGlyphs() {
  const draw = CanvasRenderingContext2D.prototype.fillText;
  window.glyphs = [];
  CanvasRenderingContext2D.prototype.fillText = function (letter, x, y, ...rest) {
    if (this.canvas.classList.contains('intro-title')) {
      window.glyphs.push({letter, x, y, font:this.font, matrix:this.getTransform()});
    }
    return draw.call(this, letter, x, y, ...rest);
  };
}

async function judgeLetters(page) {
  const stats = await page.evaluate(() => {
    const figures = document.querySelector('.intro-figures');
    const {width, height} = figures;
    const mask = figures.getContext('2d').getImageData(0,0,width,height).data;
    const g = new OffscreenCanvas(width,height).getContext('2d', {willReadFrequently:true});
    return window.glyphs.slice(-8).map(({letter, x, y, font, matrix}) => {
      g.reset();
      g.font = font;
      g.setTransform(matrix);
      g.fillText(letter,x,y);
      const ink = g.getImageData(0,0,width,height).data;
      let first = height, last = 0, highestHidden = height, area = 0, hidden = 0;
      for (let i=3; i<ink.length; i+=4) {
        if (ink[i] < 128) continue;
        const row = Math.floor(i/(4*width));
        first = Math.min(row,first);
        last = row;
        area++;
        if (mask[i] >= 128) {
          highestHidden = Math.min(row,highestHidden);
          hidden++;
        }
      }
      return {letter, visible: (area-hidden)/area,
        clear: Math.min(1,(highestHidden-first)/(last-first+1))};
    });
  });
  assert.equal(stats.map(s => s.letter).join(''), 'DELAWARE');
  for (const {letter,visible,clear} of stats) {
    check(visible >= .65 && clear >= .55, letter,
      (100*visible).toFixed(2) + '% visible, ' + (100*clear).toFixed(2) + '% clear from top');
  }
}

async function judgeLayers(page, shot) {
  const panel = page.locator('.intro-panel');
  const box = await panel.boundingBox();
  const clip = { left: Math.round(box.x), top: Math.round(box.y),
    width: Math.round(box.width), height: Math.round(box.height) };
  const rendered = await sharp(shot).extract(clip).ensureAlpha().raw().toBuffer();
  const pngs = await panel.locator('canvas').evaluateAll(nodes => nodes.map(n => n.toDataURL().split(',')[1]));
  const [base, type, mask] = await Promise.all(pngs.map(png =>
    sharp(Buffer.from(png, 'base64')).ensureAlpha().raw().toBuffer()));
  assert.equal(base.length, rendered.length);
  let letters = 0, hidden = 0, error = 0, sky = 0, falsePositives = 0, white = 0, solid = 0;
  for (let i = 0; i < base.length; i += 4) {
    // In original scan coordinates, exclude the flag, heads, raised oar and horizon.
    const x = (i/4 % clip.width) * 589/clip.width + 5;
    const y = Math.floor(i/4/clip.width) * 341/clip.height + 5;
    const foreground = mask[i+3] >= 128;
    if (y < 128 && (x < 220 || x > 410 || (x < 310 && y < 100) || y < 38)) {
      sky++;
      if (foreground) falsePositives++;
    }
    if (type[i+3] < 128) continue;
    letters++;
    if (foreground) {
      hidden++;
      const a = lab(rendered, i), b = lab(base, i);
      error += Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
    } else if (type[i+3] === 255 && mask[i+3] === 0) {
      solid++;
      if (Math.min(rendered[i], rendered[i+1], rendered[i+2]) > 245) white++;
    }
  }
  check(hidden/letters >= .08 && hidden/letters <= .4, 'occluded', hidden/letters);
  check(error/hidden < 5, 'mean Delta E', error/hidden);
  check(falsePositives/sky < .01, 'sky false positives', falsePositives/sky);
  check(white/solid > .95, 'visible white', white/solid);
}

let server, browser;
try {
  const config = { outDir, rollupOptions: { input: resolve('intro-demo.html') } };
  await build({ build: config, logLevel: 'error' });
  server = await preview({ build: config, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  // Use the full browser compositor for the drift benchmark. The standalone
  // headless shell uses software rendering on this Windows machine.
  browser = await chromium.launch({ channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    (existsSync(chromium.executablePath()) ? undefined : 'C:/Program Files/Google/Chrome/Application/chrome.exe') });
  await mkdir('tests/shots', { recursive: true });
  for (const [width, height] of [[1440,900], [390,844]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    page.on('pageerror', e => failures.push(e.message));
    await page.addInitScript(recordGlyphs);
    await page.addInitScript(() => new PerformanceObserver(list => {
      window.lcp = list.getEntries().at(-1).startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true }));
    await page.goto(server.resolvedUrls.local[0] + 'intro-demo.html');
    await page.waitForSelector('.intro-ready');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(document.querySelector('.intro-title').getAnimations().map(a => a.finished));
    });
    if (width === 1440) {
      await page.mouse.move(1100, 420);
      const median = await page.evaluate(async () => {
        const times = [];
        for (let i=0; i<122; i++) times.push(await new Promise(requestAnimationFrame));
        return times.slice(1).map((t,i) => t-times[i]).sort((a,b) => a-b)[60];
      });
      check(median <= 16.70001, 'median drift ms', median);
    }
    const shot = await page.screenshot({path: 'tests/shots/intro-' + width + '.png'});
    const lcp = await page.evaluate(() => window.lcp);
    check(lcp > 0 && lcp <= 2500, width + ' LCP ms', lcp);
    await judgeLayers(page, shot);
    await judgeLetters(page);
    const {violations} = await new AxeBuilder({page}).analyze();
    check(!violations.length, width + ' axe', violations.map(v => [v.id,v.nodes.map(n => n.failureSummary)]));
    const begin = page.getByRole('button', {name:'Begin'});
    for (let i=0; i<6 && !(await begin.evaluate(b => b === document.activeElement)); i++) await page.keyboard.press('Tab');
    check(await begin.evaluate(b => b.matches(':focus-visible') && parseFloat(getComputedStyle(b).outlineWidth) >= 2),
      'keyboard focus ring', width);
    await page.keyboard.press('Enter');
    if (width === 1440) {
      await page.evaluate(() => {
        for (const animation of document.getAnimations()) {
          animation.pause();
          animation.currentTime = 540;
        }
      });
      const mid = await page.screenshot({ path: 'tests/shots/intro-begin.png' });
      const top = Math.floor((await page.locator('.intro-panel').boundingBox()).y);
      assert.ok(top > 0);
      const {channels} = await sharp(mid).extract({left:0,top:0,width,height:top}).png().toBuffer().then(png => sharp(png).stats());
      check(channels[0].max < 200, 'letters clipped to frame', channels[0].max);
      await page.evaluate(() => document.getAnimations().forEach(a => a.play()));
    } else assert.equal(await page.locator('.intro').count(), 0);
    await page.getByText('The story begins.').waitFor();
    await context.close();
  }
  assert.deepEqual(failures, []);
} finally {
  await browser?.close();
  await server?.close();
  await rm(outDir, { recursive:true, force:true });
}
