import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const target = '.cache/screenshots';
await mkdir(target, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined),
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  for (const [name, route] of [
    ['overview', '/'],
    ['appearance', '/appearance'],
    ['about', '/about'],
    ['chat', '/chat'],
  ]) {
    await page.goto(`http://127.0.0.1:5173${route}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${target}/${name}-desktop.png`, fullPage: true });
  }
  await page
    .getByRole('textbox', { name: 'Message PriyoGPT' })
    .fill('I’d like a little space to think through an idea.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.screenshot({ path: `${target}/chat-conversation-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [name, route] of [
    ['overview', '/'],
    ['appearance', '/appearance'],
    ['about', '/about'],
    ['chat', '/chat'],
  ]) {
    await page.goto(`http://127.0.0.1:5173${route}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${target}/${name}-mobile.png`, fullPage: true });
  }
  await page
    .getByRole('textbox', { name: 'Message PriyoGPT' })
    .fill('A fresh conversation, at my own pace.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.screenshot({ path: `${target}/chat-conversation-mobile.png`, fullPage: true });
  console.log(`Screenshots saved to ${target}`);
} finally {
  await browser.close();
}
