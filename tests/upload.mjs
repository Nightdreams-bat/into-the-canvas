/** Run node tests/upload.mjs. Tests the static demo in a fresh Chromium profile
 * and prints input-to-ready timings, device, model bytes and screenshots. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const options = { build: {outDir:'.cache/upload-judge', rollupOptions:{input:'upload-demo.html'}}, logLevel:'error' };
await build(options);
const server = await preview({ ...options, preview: { host:'127.0.0.1', port:0 } });
const wasm = process.argv.includes('--wasm');
let browser;
try {
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    (!existsSync(chromium.executablePath()) && existsSync(chrome) ? chrome : undefined),
    args:['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1280,height:850}});
  const errors = [];
  // Simulate a browser without WebGPU in the inference worker only.
  if (wasm) await page.context().route(/depth-worker[^/]*\.js(?:\?|$)/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: "Object.defineProperty(navigator,'gpu',{value:undefined});\n" + await response.text() });
  });
  let modelBytes = 0;
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.context().on('response', r => {
    if (r.url().includes('.onnx') && r.status()===200)
      modelBytes += Number(r.headers()['content-length'] || r.headers()['x-linked-size'] || 0);
  });
  await page.goto(new URL('upload-demo.html', server.resolvedUrls.local[0]).href);
  await mkdir('tests/shots',{recursive:true});
  for (const kind of ['cold','warm']) {
    const start = Date.now();
    if (kind==='cold') await page.locator('input').setInputFiles('public/paintings/11417.jpg');
    else await page.evaluate(async () => {
      const canvas=document.createElement('canvas');
      canvas.width=720; canvas.height=480;
      const ctx=canvas.getContext('2d');
      const sky=ctx.createLinearGradient(0,0,0,235);
      sky.addColorStop(0,'#5279ab'); sky.addColorStop(1,'#eee8cd');
      ctx.fillStyle=sky; ctx.fillRect(0,0,720,235);
      ctx.fillStyle='#779286'; ctx.beginPath(); ctx.moveTo(0,200); ctx.lineTo(170,110);
      ctx.lineTo(320,205);ctx.lineTo(510,145);ctx.lineTo(720,215);ctx.lineTo(720,245);
      ctx.lineTo(0,245);ctx.fill();
      ctx.fillStyle='#ccb788'; ctx.fillRect(0,235,720,245);
      ctx.fillStyle='#736a5b';ctx.beginPath();ctx.ellipse(384,387,109,17,0,0,7);ctx.fill();
      const ball=ctx.createRadialGradient(330,260,3,358,303,95);
      ball.addColorStop(0,'#ffdea4');ball.addColorStop(.4,'#db7639');ball.addColorStop(1,'#58281e');
      ctx.fillStyle=ball;ctx.beginPath();ctx.arc(360,300,90,0,7);ctx.fill();
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      const data=new DataTransfer();
      data.items.add(new File([blob],'sphere.png',{type:'image/png'}));
      document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data}));
    });
    const name=kind==='cold'?'11417.jpg':'sphere.png';
    await page.waitForFunction(name=>window.uploadResult?.name===name ||
      !!document.querySelector('[role=alert]')?.textContent,name,{timeout:420000});
    const message = await page.locator('[role=alert]').textContent();
    assert.equal(message,'',errors.join('\n') || message);
    const elapsed=Date.now()-start;
    const stats=await page.evaluate(()=>{
      const {depthCanvas,width,height,device,dtype,ms}=window.uploadResult;
      const ctx=depthCanvas.getContext('2d');
      const sample=(x,y)=>ctx.getImageData(x,y,1,1).data[0];
      return {width,height,depthWidth:depthCanvas.width,depthHeight:depthCanvas.height,
        near:sample(width>>1,Math.floor(height*.625)),far:sample(width>>1,height>>3),device,dtype,ms};
    });
    assert.equal(stats.width,stats.depthWidth);
    assert.equal(stats.height,stats.depthHeight);
    if(kind==='warm') assert.ok(stats.near>stats.far,JSON.stringify(stats));
    await page.locator('#view').hover({position:{x:50,y:80}});
    if (wasm) assert.equal(stats.device,'wasm');
    const path='tests/shots/upload-'+(wasm?'wasm-':'')+kind+'.png';
    await page.screenshot({path});
    console.log(JSON.stringify({kind,elapsed,modelBytes,path,...stats}));
  }
  assert.deepEqual(errors,[]);
} finally { await browser?.close(); await server.close(); }
