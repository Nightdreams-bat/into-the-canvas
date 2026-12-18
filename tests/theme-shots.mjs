/** Run node tests/theme-shots.mjs with Playwright Chromium and @axe-core/playwright installed.
 * Starts a local Vite server, checks both modes and writes viewport captures to tests/shots. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createServer } from 'vite';
const server = await createServer({ server: { host:'127.0.0.1', port:0 }, logLevel:'error' });
let browser;
try {
  await server.listen();
  const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    (existsSync(chromium.executablePath()) ? undefined : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
  browser = await chromium.launch({executablePath:chrome,args:['--enable-unsafe-swiftshader']});
  await mkdir('tests/shots',{recursive:true});
  for (const [width,height] of [[1440,900],[390,844]]) {
    for (const mode of ['painting','reality']) {
      const context = await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
      const page = await context.newPage();
      await page.goto(server.resolvedUrls.local[0] + 'theme-demo.html?mode=' + mode);
      await page.waitForSelector('body[data-ready="true"]');
      const report = await page.evaluate(async () => {
        await document.fonts.ready;
        return {faces:[...document.fonts].filter(f=>f.status==='loaded').map(f=>[f.family,f.style,f.weight]),
          files:performance.getEntriesByType('resource').filter(r=>r.name.includes('.woff')).map(r=>new URL(r.name).pathname.split('/').pop()),
          overflow:document.documentElement.scrollWidth>innerWidth};
      });
      const {violations} = await new AxeBuilder({page}).analyze();
      const path = 'tests/shots/theme-' + mode + '-' + width + 'x' + height + '.png';
      await page.screenshot({path});
      console.log(JSON.stringify({path,...report,violations:violations.map(v=>({rule:v.id,nodes:v.nodes.map(n=>n.target)}))}));
      assert.equal(report.overflow,false);
      assert.equal(new Set(report.faces.map(f=>f[0])).size,3);
      assert.equal(violations.filter(v=>v.id==='color-contrast').length,0);
      await context.close();
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
