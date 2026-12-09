import { test, expect } from '@playwright/test';

test('homepage dissolves over a ready chat page, then releases input and resources', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const start = new Date();
  await page.clock.install({ time: start });
  await page.goto('/');
  // Hold the animation clock while inspecting its short-lived layers under test-runner load.
  await page.clock.pauseAt(new Date(start.getTime() + 10000));
  const previousLength = await page.evaluate(() => history.length);
  const button = page.locator('.hero-actions a[href="/chat"]');
  const bounds = (await button.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, {
    clickCount: 2,
    delay: 20,
  });
  await page.clock.runFor(250);
  await expect(page).toHaveURL('/chat');
  const overlay = page.locator('.ash-transition');
  await expect(overlay).toHaveAttribute('data-phase', 'dissolving');
  expect(Number(await overlay.getAttribute('data-particle-count'))).toBeGreaterThanOrEqual(2000);
  await expect(page.locator('.ash-veil')).toHaveCSS('opacity', '1');
  await expect(page.locator('#root .chat-shell')).toHaveCount(1);
  await expect(page.locator('#ash-frozen-page .hero')).toHaveCount(1);
  await expect(page.locator('#root')).toHaveAttribute('inert', '');
  expect(await page.evaluate(() => history.length)).toBe(previousLength + 1);
  await expect.poll(() => overlay.getAttribute('data-progress')).not.toBe('0.000');
  await page.clock.runFor(1100);
  await expect(overlay).toHaveCount(0, { timeout: 2500 });
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.locator('main')).toBeFocused();
  await expect(
    page.locator('.ash-particles, .ash-filter-definitions, #ash-frozen-page'),
  ).toHaveCount(0);
  await page
    .getByRole('textbox', { name: 'Message PriyoGPT' })
    .fill('Input is ready after the transition.');
  expect(errors).toEqual([]);
});

test('footer CTA freezes the current scrolled viewport', async ({ page }) => {
  await page.goto('/');
  const button = page.locator('.closing-section a[href="/chat"]');
  await button.scrollIntoViewIfNeeded();
  const sourceTop = await page
    .locator('#root')
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(sourceTop).toBeLessThan(-100);
  await button.click();
  await expect(page.locator('.ash-transition')).toBeVisible();
  const frozenTop = await page
    .locator('#ash-frozen-page')
    .evaluate((element) => parseFloat(element.style.top));
  expect(frozenTop).toBeCloseTo(sourceTop, 0);
  await expect(page.locator('.ash-transition')).toHaveCount(0, { timeout: 2500 });
  await expect(page.getByRole('heading', { name: 'What’s on your mind?' })).toBeVisible();
});

test('back-to-home dissolves the chat and preserves its draft in the frozen frame', async ({
  page,
}, testInfo) => {
  const start = new Date();
  await page.clock.install({ time: start });
  await page.goto('/chat');
  await page.clock.pauseAt(new Date(start.getTime() + 5000));
  await page
    .getByRole('textbox', { name: 'Message PriyoGPT' })
    .fill('A draft visible when leaving.');
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await page.getByRole('link', { name: 'Back to home' }).click();
  await page.clock.runFor(250);
  await expect(page).toHaveURL('/');
  await expect(page.locator('#root .hero')).toHaveCount(1);
  await expect(page.locator('#ash-frozen-page textarea')).toHaveValue(
    'A draft visible when leaving.',
  );
  await page.clock.runFor(1100);
  await expect(page.locator('.ash-transition')).toHaveCount(0, { timeout: 2500 });
  await expect(page.locator('#hero-heading')).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
});

test('browser back interrupts the dissolve and forward navigation remains usable', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.locator('.ash-transition')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await page.goForward();
  await expect(page).toHaveURL('/chat');
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await page.getByRole('textbox').fill('History navigation still works.');
});

test('both device and saved reduced-motion preferences skip the particle effect', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.getByRole('textbox')).toBeVisible();
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem(
      'priyogpt.appearance.v1',
      JSON.stringify({ palette: 'lavender', glass: 65, softness: 60, reducedMotion: true }),
    );
  });
  await page.reload();
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.getByRole('textbox')).toBeVisible();
  await expect(page.locator('.ash-transition')).toHaveCount(0);
});

test('resize and changing motion preferences cleanly end an active transition', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.locator('.ash-transition')).toBeVisible();
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width - 10, height: viewport.height });
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await page.goto('/');
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.locator('.ash-transition')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
});

test('unavailable Canvas falls back to working navigation without locking the page', async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = (() =>
      null) as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto('/');
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page).toHaveURL('/chat');
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await page.getByRole('textbox').fill('The fallback is usable.');
});
