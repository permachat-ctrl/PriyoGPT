import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function mockSignedInSession(page: Page) {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'composer-test-user',
          username: 'composer_tester',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'composer-test-csrf',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
    }),
  );
}

async function settleResize(input: Locator) {
  await input.evaluate(async (element) => {
    // Let the resize observer set the new height before waiting for its transition.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
  });
}

test('draft growth is capped, scrollable, and resets after sending', async ({ page }) => {
  await mockSignedInSession(page);
  await page.goto('/chat');
  const input = page.getByRole('textbox', { name: 'Message PriyoGPT' });
  const send = page.getByRole('button', { name: 'Send message' });
  await expect(send).toBeDisabled();
  const initialHeight = (await input.boundingBox())!.height;
  await input.fill(' \n ');
  await input.press('Enter');
  await expect(page).toHaveURL('/chat');
  await expect(send).toBeDisabled();

  await input.fill('One line');
  await expect.poll(async () => (await input.boundingBox())!.height).toBe(initialHeight);
  await input.press('End');
  await input.press('Shift+Enter');
  await input.press('Shift+Enter');
  await expect
    .poll(async () => (await input.boundingBox())!.height)
    .toBeGreaterThan(initialHeight + 30);
  await expect(page).toHaveURL('/chat');

  const longDraft = Array.from(
    { length: 60 },
    (_, i) => `Line ${i + 1}: a little room to think.`,
  ).join('\n');
  await input.fill(longDraft);
  await expect.poll(() => input.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect((await input.boundingBox())!.height).toBeLessThanOrEqual(240);
  await input.press('ControlOrMeta+End');
  await input.pressSequentially(' The end.');
  await expect.poll(() => input.evaluate((el) => el.scrollTop > 0)).toBe(true);
  await expect(send).toBeInViewport();
  await input.press('Enter');
  await expect(page.locator('.message-body')).toHaveText(longDraft + ' The end.');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect.poll(async () => (await input.boundingBox())!.height).toBe(initialHeight);
  await expect(send).toBeDisabled();
});

test('a draft reflows on resize and stays anchored on narrow and short screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto('/chat');
  const input = page.getByRole('textbox');
  const draft = 'A thoughtful message with room to breathe. '.repeat(7);
  await input.fill(draft);
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() => input.evaluate((el) => el.clientHeight >= el.scrollHeight - 1))
    .toBe(true);
  const wideHeight = (await input.boundingBox())!.height;
  await page.setViewportSize({ width: 320, height: 740 });
  await expect.poll(async () => (await input.boundingBox())!.height).toBeGreaterThan(wideHeight);

  for (const size of [
    { width: 320, height: 568 },
    { width: 390, height: 480 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await settleResize(input);
    await expect(input).toHaveValue(draft);
    await expect(input).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Send message' })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#composer-hint')).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => (await input.boundingBox())!.height)
      .toBeLessThanOrEqual(size.height * 0.3 + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const before = (await page.locator('.chat-composer').boundingBox())!;
    await input.fill('Short again');
    await settleResize(input);
    await expect.poll(async () => (await input.boundingBox())!.height).toBeLessThan(60);
    const after = (await page.locator('.chat-composer').boundingBox())!;
    expect(Math.abs(before.y + before.height - after.y - after.height)).toBeLessThan(2);
    await input.fill(draft);
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`${colorScheme}: glass composer is readable in empty, focused and long-draft states`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/chat');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('#composer-hint')).toContainText('Enter to send');
    await expect(page.locator('#composer-hint')).toContainText('Shift + Enter for a new line');
    await page.screenshot({
      path: testInfo.outputPath(`composer-${colorScheme}-empty.png`),
      fullPage: true,
    });
    const input = page.getByRole('textbox');
    await input.fill('Help me turn a small idea into something meaningful.');
    await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
    await expect(input).toHaveCSS('transition-duration', '0s');
    expect(
      (
        await new AxeBuilder({ page })
          .include('.composer-region')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`composer-${colorScheme}-focused.png`),
      fullPage: true,
    });
    await input.fill('A long draft. '.repeat(1500));
    await expect(page.locator('.character-count')).toContainText('20,000');
    await expect(page.getByRole('button', { name: 'Send message' })).toBeInViewport();
    expect((await input.boundingBox())!.height).toBeLessThanOrEqual(240);
    await page.screenshot({
      path: testInfo.outputPath(`composer-${colorScheme}-long.png`),
      fullPage: true,
    });
    await input.fill('');
    await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();
    expect(
      (
        await new AxeBuilder({ page })
          .include('.composer-region')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
  });
}

test('stop stays available with an empty draft and Enter cannot send during generation', async ({
  page,
}) => {
  let requests = 0;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/generate', async (route) => {
    requests++;
    // Hold a test-only response until Stop cancels it.
    await waiting;
    await route
      .fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"done"}\n\n' })
      .catch(() => {});
  });
  try {
    await mockSignedInSession(page);
    await page.goto('/chat');
    const input = page.getByRole('textbox');
    await input.fill('Start a response');
    await input.press('Enter');
    const stop = page.getByRole('button', { name: 'Stop response' });
    await expect(stop).toBeEnabled();
    await expect(input).toHaveValue('');
    await expect(page.getByRole('combobox', { name: /AI model/ })).toBeDisabled();
    await input.fill('Keep this follow-up');
    await input.press('Enter');
    await expect(input).toHaveValue('Keep this follow-up');
    await expect.poll(() => requests).toBe(1);
    await stop.click();
    await expect(page.getByText('Response stopped.', { exact: true })).toBeVisible();
    await expect(input).toHaveValue('Keep this follow-up');
    await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
    await expect(page.getByRole('combobox', { name: /AI model/ })).toBeEnabled();
    expect(requests).toBe(1);
  } finally {
    release();
  }
});
