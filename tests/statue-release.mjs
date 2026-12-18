// Run after npm run build. Set SHOTS to save the morph and each rider handoff.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width:1280, height:720 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  const url = server.resolvedUrls.local[0];
  const shot = async name => {
    if (!shots) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({path:join(shots,name + '.png')});
  };
  await page.goto(url);
  await page.mouse.move(640,360);
  const door = id => page.locator('.entrance a[href="#' + id + '"]');
  await door('painting').waitFor();
  await page.waitForTimeout(950);
  await shot('start');
  await door('painting').press('Enter');
  await page.locator('.intro-ready').waitFor();
  await page.locator('.intro-gallery').click();
  await door('statue').waitFor();
  await door('statue').press('Enter');
  await page.locator('.samples').waitFor();
  await page.locator('.leave').click();
  await door('painting').waitFor();
  await page.goto(url + '#painting');
  await page.reload();
  await page.locator('.intro-ready').waitFor();
  assert.ok(!await door('painting').isVisible());
  const phone = await browser.newPage({ viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce' });
  phone.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  phone.on('pageerror', e => errors.push(e.message));
  await phone.goto(url);
  await phone.locator('.metal').waitFor();
  await phone.evaluate(() => document.fonts.ready);
  if (shots) await phone.screenshot({path:join(shots,'start-phone.png')});
  await phone.locator('.metal').tap();
  await phone.locator('.samples').waitFor();
  await phone.evaluate(() => Promise.all(Array.from(document.querySelectorAll('.selection img'), img => img.decode())));
  if (shots) await phone.screenshot({path:join(shots,'landing-phone.png')});
  await phone.locator('.samples button').first().tap();
  await phone.locator('.battle .chapter h2').waitFor();
  if (shots) await phone.screenshot({path:join(shots,'chapter-phone.png')});
  await phone.close();
  await page.goto(url + '#statue');
  await page.reload();
  await page.locator('.samples').waitFor();
  assert.ok(!await door('statue').isVisible());
  await shot('landing');
  await page.locator('.credits').click();
  await page.locator('.attribution a').first().waitFor();
  await shot('credits');
  await page.keyboard.press('Escape');
  console.log('Start choice, keyboard, touch, reduced motion and both deep links passed');
  for (const [i,id] of ['washington','napoleon','joan-of-arc','prince-eugene'].entries()) {
    await page.evaluate(async ({ id, shots, first }) => {
      const base = '/leaders/' + id + '/';
      const { battle } = await (await fetch(base + 'leader.json')).json();
      const artwork = new Image();
      artwork.src = base + battle.image;
      await artwork.decode();
      const { x, y } = battle.origin;
      // At the handoff the rider should occupy exactly the same screen pixels
      // as a cover crop anchored at the authored point, before the pullback.
      const scale = Math.max(innerWidth/artwork.width, innerHeight/artwork.height);
      const w = artwork.width*scale, h = artwork.height*scale;
      const size = 41;
      const crop = document.createElement('canvas');
      crop.width = crop.height = size;
      const ctx = crop.getContext('2d', { willReadFrequently:true });
      const dx = Math.round(x*innerWidth) - 20, dy = Math.round(y*innerHeight) - 20;
      ctx.drawImage(artwork, (innerWidth-w)*x-dx, (innerHeight-h)*y-dy, w, h);
      const target = ctx.getImageData(0,0,size,size).data;
      window.handoff = null;
      const frames = window.framesTaken = {};
      const times = window.frameTimes = [];
      const observer = new MutationObserver(() => {
        const canvas = document.querySelector('.battle canvas');
        if (!canvas) return;
        const t = Number(canvas.dataset.progress);
        if (!t && times.length) return;
        times.push(performance.now());
        if (t >= .55 && !window.handoff) {
          ctx.drawImage(canvas, -dx, -dy);
          const actual = ctx.getImageData(0,0,size,size).data;
          const delta = actual.reduce((sum,c,j) => sum + Math.abs(c-target[j]), 0);
          window.handoff = { x, y, t, meanError:delta/(3*size*size) };
        }
        if (shots) for (const percent of first ? [0,30,55,60,80,100] : [55]) {
          if (t*100 >= percent && !frames[percent]) frames[percent] = canvas.toDataURL();
        }
        if (t === 1) observer.disconnect();
      });
      observer.observe(document.querySelector('.battle'), { subtree:true, attributes:true, attributeFilter:['data-progress'] });
    }, { id, shots:!!shots, first:!i });
    await page.locator('.samples button').nth(i).click();
    if (!i && shots) {
      await page.locator('.identified').waitFor();
      await page.waitForTimeout(900);
      await shot('recognition');
    }
    const canvas = page.locator('.battle canvas');
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute('data-leader'), id);
    await page.locator('.battle canvas[data-progress="1.00000"]').waitFor();
    await page.locator('.battle .chapter h2').waitFor();
    const { frames, times } = await page.evaluate(() => ({ frames:window.framesTaken, times:window.frameTimes }));
    const dt = times.slice(1).map((t,j) => t-times[j]).sort((a,b) => a-b);
    console.log(id, times.length, 'frames, median', dt[Math.floor(dt.length/2)].toFixed(2), 'ms, duration',
      Math.round(times.at(-1)-times[0]), 'ms,', await page.locator('.battle .chapter h2').innerText());
    assert.ok(times.length > 10);
    const handoff = await page.evaluate(() => window.handoff);
    console.log('Rider handoff', handoff);
    assert.ok(handoff.t < .59 && handoff.meanError < 10, id + ' rider misaligned');
    for (const [percent, data] of Object.entries(frames)) {
      await writeFile(join(shots,id + '-' + percent + '.png'), Buffer.from(data.split(',')[1], 'base64'));
    }
    if (shots && !i) {
      await page.waitForTimeout(1400);
      await page.screenshot({path:join(shots,'chapter.png')});
    }
    for (const step of await page.locator('.battle .chapter-steps button').all()) {
      await step.click();
      assert.match(await page.locator('.battle .chapter-prose a').first().getAttribute('href'), /^https?:/);
    }
    assert.equal(await page.locator('.battle h2').innerText(), 'Legacy');
    if (!i && shots) {
      await page.waitForTimeout(1450);
      await shot('legacy');
    }
    await page.locator('.battle .whole').click();
    await page.locator('.battle .resume').click();
    await page.locator('.again').click();
  }
  await page.locator('.leave').click();
  await door('statue').waitFor();
  assert.deepEqual(errors, []);
  console.log('No console or page errors');
} finally {
  await browser?.close();
  await server.close();
}
