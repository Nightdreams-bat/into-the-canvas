import { chromium } from 'playwright';
import { createServer } from 'vite';
import { readFile, mkdir } from 'node:fs/promises';
import { names } from '../src/statue/classify.js';
import assert from 'node:assert/strict';

const ids = Object.keys(names);
const fixtures = [];
const files = new Set();
const { classes } = JSON.parse(await readFile('public/leaders/embeddings.json'));
for (const id of ids) {
  const dir = '/leaders/' + id + '/refs/';
  const licenses = JSON.parse(await readFile('public' + dir + 'LICENSES.json'));
  for (const f of licenses) {
    assert.ok(f.author && f.source && f.licenseUrl);
    assert.match(f.license, /^(CC BY(-SA)? [0-9.]+( at)?|CC0|Public domain)$/);
    assert.ok(!files.has(f.source), 'Repeated image ' + f.source);
    files.add(f.source);
  }
  const count = licenses.filter(f => f.split === 'reference').length;
  assert.ok(id === 'unknown' ? count === 10 : count >= 8 && count <= 12);
  assert.equal(classes[id].photos.length, count);
  const set = licenses.filter(f => f.split === 'holdout');
  assert.equal(set.length, id === 'unknown' ? 5 : 3);
  fixtures.push(...set.map(f => ({ id, path: dir + f.file })));
}

// Inverse projective mapping with a slight overscan. Add intersecting
// screen/scanline frequencies and a soft reflection in the upper right.
async function run({ path, screen }) {
  const { recognizeStatue } = await import('/src/statue/recognize.js');
  const source = await createImageBitmap(await (await fetch(path)).blob());
  let bitmap = source;
  if (screen) {
    const { width: w, height: h } = source;
    const ctx = new OffscreenCanvas(w,h).getContext('2d');
    ctx.drawImage(source,0,0);
    const src = ctx.getImageData(0,0,w,h).data;
    const out = ctx.createImageData(w,h);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const u=x/w-0.5, v=y/h-0.5;
      const z=1.13+0.12*u-0.07*v;
      const a=Math.floor(w*(0.5+(u+0.034*v)/z));
      const b=Math.floor(h*(0.5+(v-0.034*u)/z));
      const glare=0.36*Math.exp(-15*((u-0.28)**2+(v+0.31)**2));
      const noise=7*Math.sin(2.7*x+0.11*y)*Math.sin(2.55*x)+5*Math.sin(2.7*y);
      const i=4*(y*w+x);
      for (let k=0;k<3;k++) out.data[i+k]=(src[4*(b*w+a)+k]*0.91+12)*(1-glare)+255*glare+noise;
      out.data[i+3]=255;
    }
    bitmap=await createImageBitmap(out);
  }
  const result=await recognizeStatue(bitmap);
  bitmap.close();
  source.close();
  return result;
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }));
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  page.on('console', m => { if (m.type()==='error') console.error(m.text()); });
  page.on('pageerror', console.error);
  page.on('requestfailed', req => console.error(req.url(), req.failure()));
  page.on('response', r => {
    if (!r.url().includes('?import') && /\.(onnx|wasm)(\?|$)/.test(r.url())) console.log(r.url().split('?')[0],r.headers()['content-length'],'bytes');
  });
  await page.addInitScript(() => {
    window.requests = [];
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = options => {
      window.requests.push(options);
      return open(options);
    };
  });
  await page.goto(server.resolvedUrls.local[0] + 'statue-demo.html?judge');
  await page.waitForSelector('.sc-open');
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => window.requests.length), 0);
  await mkdir('tests/shots', { recursive: true });
  await page.screenshot({path: 'tests/shots/statue-capture.png'});
  const times=[];
  for (const screen of [false,true]) {
    const matrix = Object.fromEntries(ids.map(id => [id, Object.fromEntries(ids.map(key => [key,0]))]));
    for (const { id, path } of fixtures) {
      const r=await page.evaluate(run,{ path, screen });
      matrix[id][r.id]++;
      times.push(r.ms);
      console.log(path.split('/').pop(),id,r.id,r.ms,r.ranked.map(a=>a.id.slice(0,3)+' '+a.score.toFixed(3)).join(' '));
    }
    const known=ids.slice(0,-1).reduce((sum,id)=>sum+matrix[id][id],0);
    const rejected=matrix.unknown.unknown;
    const accuracy=(known+rejected)/fixtures.length;
    console.table(matrix);
    console.log(screen?'Screen':'Original', { accuracy, knownTop1: known/12, unknownRejection: rejected/5 });
    if (Math.min(accuracy, known/12) < (screen?0.8:0.9) || rejected<4) process.exitCode=1;
  }
  const cold=times.shift();
  console.log({ cold, warmMedian: times.sort((a,b)=>a-b)[Math.floor(times.length/2)] });
  await page.setViewportSize({ width: 375, height: 720 });
  await page.getByText('Take a photo').click();
  await page.waitForSelector('video');
  assert.equal(await page.evaluate(() => window.requests[0].video.facingMode), 'environment');
  await page.evaluate(() => { window.stream = document.querySelector('video').srcObject; });
  await page.getByLabel('Capture photo').click();
  await page.waitForSelector('video', { state: 'hidden' });
  assert.equal(await page.evaluate(() => window.stream.getTracks()[0].readyState), 'ended');
  await page.waitForFunction(() => document.querySelector('output').textContent.endsWith(' ms'));
  await page.locator('input').setInputFiles('public' + fixtures[0].path);
  await page.waitForFunction(() => document.querySelector('output').textContent.startsWith('George Washington'));
  await page.evaluate(async path => {
    const data = new DataTransfer();
    const blob = await (await fetch(path)).blob();
    data.items.add(new File([blob], 'paste.jpg', { type: 'image/jpeg' }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
  }, fixtures.find(f => f.id === 'prince-eugene').path);
  await page.waitForFunction(() => document.querySelector('output').textContent.startsWith('Prince Eugene'));
  console.log('Camera, upload and paste passed');
} finally {
  await browser?.close();
  await server.close();
}
