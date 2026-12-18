import { chromium } from 'playwright';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import path from 'node:path';

const url = process.argv[2] || 'http://127.0.0.1:5191/';
const output = path.resolve(process.env.DEMO_DIR || 'D:/tmp/canvas-demo');
const size = { width: 1920, height: 1080 };
await mkdir(output, { recursive: true });
const staging = await mkdtemp(path.join(output, 'take-'));
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
try {
  const context = await browser.newContext({ viewport: size, recordVideo: { dir: staging, size } });
  const page = await context.newPage();
  const video = page.video();
  page.setDefaultTimeout(10000);
  const pause = ms => page.waitForTimeout(ms);
  const button = name => page.getByRole('button', { name }).first();
  async function shot(label, action, hold = 2200) {
    try {
      await action();
      await pause(hold);
      console.log('Captured ' + label);
      return true;
    } catch (error) {
      console.warn('Skipped ' + label + ' — ' + error.message.slice(0, 900));
      return false;
    }
  }
  await page.goto(new URL('#painting', url).href, { waitUntil: 'commit', timeout: 60000 });
  await shot('intro', () => button(/^(begin|step inside)/i).waitFor({ timeout: 60000 }), 3000);
  await shot('enter painting', () => button(/^(begin|step inside)/i).click());
  await shot('first chapter', async () => {
    if (!(await button(/^next\b/i).isVisible())) await button(/^(start tour|tour|start story|story|chapters)$/i).click();
    await button(/^next\b/i).waitFor();
  });
  for (const chapter of ['second chapter', 'third chapter']) {
    await shot(chapter, () => button(/^next\b/i).click());
  }

  await shot('Reality wipe control', async () => {
    const slider = page.getByRole('slider', { name: /painting vs record/i });
    await slider.focus();
    await slider.press('Home');
    for (let i = 0; i < 6; i++) { await slider.press('PageUp'); await pause(120); }
    await slider.press('End');
  });
  await shot('source passage', async () => {
    let source = page.getByRole('link', { name: /knox|washington to/i }).first();
    if (!(await source.isVisible())) {
      const whole = button(/whole painting/i);
      if (await whole.isVisible()) await whole.click();
      await button(/show reality/i).click();
      source = page.getByRole('complementary', { name: /sources for/i }).getByRole('link').first();
    }
    await source.scrollIntoViewIfNeeded();
    await source.focus();
    await pause(2500);
    // Keep the passage on film while the linked source opens in its own tab.
    const [popup] = await Promise.all([page.waitForEvent('popup'), source.click()]);
    console.log('Opened source: ' + popup.url());
    await popup.close();
  });
  const whole = button(/whole painting/i);
  if (await whole.isVisible()) await shot('whole painting', () => whole.click());
  if (await button(/show painting/i).isVisible()) await shot('restore painting', () => button(/show painting/i).click());
  if (await shot('Look around', () => button(/look around/i).click())) {
    await shot('turn in panorama', async () => {
      await page.mouse.move(1100, 490);
      await page.mouse.down();
      try { await page.mouse.move(400, 490, { steps: 45 }); }
      finally { await page.mouse.up(); }
    });
    await shot('return through frame', () => button(/return to painting/i).click());
  }
  await shot('image picker', () => button(/bring your own painting/i).click());
  await shot('paste a portrait detail', async () => {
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
      clipboardData.items.add(new File([blob], 'portrait.png', { type: blob.type }));
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData }));
    });
    const back = button(/back to washington/i);
    const alert = page.getByRole('alert').filter({ hasText: /\S/ });
    await back.or(alert).first().waitFor({ timeout: 60000 });
    if (await alert.isVisible()) throw new Error(await alert.innerText());
    await page.mouse.move(1250, 570, { steps: 24 });
  });
  await shot('back to Washington', () => button(/back to washington/i).click());
  await context.close();
  await video.saveAs(path.join(staging, 'final.webm'));
  await rename(path.join(staging, 'final.webm'), path.join(output, 'demo.webm'));
  await rm(staging, { recursive: true });
  console.log(path.join(output, 'demo.webm'));
} finally {
  await browser.close();
}

