// Генерация PNG-иконок: python3 -m http.server 8765 & node tools/make-icons.mjs
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.env.BASE || 'http://127.0.0.1:8765';
const out = new URL('../icons/', import.meta.url).pathname;
const jobs = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['maskable-512.png', 512, 0.1],
  ['apple-touch-icon.png', 180, 0.02],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.goto(`${base}/tools/icon.html?size=${size}&pad=${pad}`);
  await page.waitForFunction(() => document.title === 'ready');
  await page.locator('#c').screenshot({ path: out + name });
  console.log('wrote', name);
}
await browser.close();
