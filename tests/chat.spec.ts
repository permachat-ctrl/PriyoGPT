import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function mockSignedInSession(page: Page, userId = 'chat-test-user') {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: userId,
          username: 'chat_tester',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'chat-test-csrf',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
    }),
  );
}

test('home CTAs open the enabled chat interface without contacting the provider in the browser', async ({
  page,
}) => {
  const errors: string[] = [];
  const outsideRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173')) outsideRequests.push(request.url());
  });
  await page.goto('/');
  await page.locator('.hero-actions').getByRole('link', { name: 'Start chatting' }).click();
  await expect(page).toHaveURL('/chat');
  await expect(page.getByRole('heading', { name: 'What’s on your mind?' })).toBeVisible();
  await expect(page.getByText('AI enabled', { exact: true })).toBeVisible();
  await expect(
    page.getByText('AI responses can be inaccurate. Take a moment to check what matters.'),
  ).toBeVisible();
  expect(errors).toEqual([]);
  expect(outsideRequests).toEqual([]);
});

test('signed-out welcome shows starter prompts and clicking Send opens a smooth sign-in modal that sends after auth', async ({
  page,
}, testInfo) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') requests.push(request.url());
  });
  await page.goto('/chat');
  const starters = page.locator('.starter-prompt');
  await expect(starters).toHaveCount(4);
  await expect(
    page.getByText('Draft a message or pick a starter — sign in when you’re ready to send.'),
  ).toBeVisible();

  await starters.first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    'Your message is saved in the box and will be sent as soon as you sign in.',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  const input = page.getByRole('textbox', { name: 'Message PriyoGPT' });
  await expect(input).not.toHaveValue('');
  await input.fill('A first conversation');
  await input.press('Enter');
  await expect(dialog).toBeVisible();
  expect(requests).toHaveLength(0);
  await expect(page).toHaveURL('/chat');

  const username = 'modal_' + testInfo.project.name + '_' + Date.now().toString(36);
  await dialog.getByRole('button', { name: 'Create account', exact: true }).click();
  await dialog.getByLabel('Username', { exact: true }).fill(username);
  await dialog.getByLabel('Password', { exact: true }).fill('browser-only modal passphrase');
  await dialog.getByRole('button', { name: 'Create my account' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/chat\/[a-zA-Z0-9-]+$/);
  await expect(page.getByRole('article', { name: 'Your message', exact: true })).toHaveCount(1);
  await expect(page.locator('.chat-message--user .message-body')).toHaveText(
    'A first conversation',
  );
  await expect(page.getByRole('article', { name: 'PriyoGPT response', exact: true })).toContainText(
    'Test gateway response for standard.',
  );
  expect(requests.some((url) => url.endsWith('/api/generate'))).toBe(true);
});

test('empty messages are prevented, Shift+Enter adds a line, and the composer grows', async ({
  page,
}) => {
  await mockSignedInSession(page);
  await page.goto('/chat');
  const input = page.getByRole('textbox', { name: 'Message PriyoGPT' });
  const send = page.getByRole('button', { name: 'Send message' });
  await expect(send).toBeDisabled();
  await input.fill('  \n  ');
  await expect(send).toBeDisabled();
  await input.press('Enter');
  await expect(page).toHaveURL('/chat');
  await input.fill('First line');
  const initialHeight = (await input.boundingBox())!.height;
  await input.press('Shift+Enter');
  await input.press('Shift+Enter');
  await input.press('Shift+Enter');
  await input.press('Shift+Enter');
  await input.pressSequentially('Last line');
  await expect(input).toHaveValue('First line\n\n\n\nLast line');
  expect((await input.boundingBox())!.height).toBeGreaterThan(initialHeight);
  await input.press('Enter');
  await expect(page.locator('.message-body')).toHaveText('First line\n\n\n\nLast line');
  await expect
    .poll(async () => (await input.boundingBox())?.height ?? Infinity)
    .toBeLessThanOrEqual(initialHeight + 1);
});

test('IME composition does not submit on Enter', async ({ page }) => {
  await mockSignedInSession(page);
  await page.goto('/chat');
  const input = page.getByRole('textbox', { name: 'Message PriyoGPT' });
  await input.fill('A composed message');
  await input.dispatchEvent('compositionstart');
  await input.press('Enter');
  await expect(page).toHaveURL('/chat');
  await input.dispatchEvent('compositionend');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/chat\/[a-zA-Z0-9-]+$/);
});

test('history restores conversations and direct-refresh links', async ({ page }, testInfo) => {
  await mockSignedInSession(page);
  await page.goto('/chat');
  await page.getByRole('textbox').fill('The first conversation');
  await page.getByRole('button', { name: 'Send message' }).click();
  const firstUrl = page.url();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await page
    .locator('.chat-sidebar')
    .getByRole('button', { name: 'New chat', exact: true })
    .click();
  await expect(page).toHaveURL('/chat');
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.getByRole('textbox')).toHaveValue('');
  await page.getByRole('textbox').fill('The second conversation');
  await page.getByRole('button', { name: 'Send message' }).click();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await page.getByRole('link', { name: 'The first conversation', exact: true }).click();
  await expect(page).toHaveURL(firstUrl);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.locator('.message-body')).toHaveText('The first conversation');
  await page.reload();
  await expect(page.locator('.message-body')).toHaveText('The first conversation');
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await expect(
    page.getByRole('navigation', { name: 'Conversation history' }).getByRole('link'),
  ).toHaveCount(2);
  await page.getByRole('link', { name: 'Back to home' }).click();
  await expect(page).toHaveURL('/');
});

test('mobile history is a keyboard accessible modal that closes with Escape', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Mobile-specific drawer');
  await page.goto('/chat');
  await page.getByRole('button', { name: 'Open chat history' }).click();
  await expect(page.getByRole('dialog', { name: 'Chat sidebar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toBeFocused();
  await expect(page.locator('.chat-workspace')).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open chat history' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open chat history' }).click();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('missing conversation links recover to a new conversation', async ({ page }) => {
  await page.goto('/chat/missing-conversation');
  await expect(page.getByRole('heading', { name: 'This chat isn’t here.' })).toBeVisible();
  await page.getByRole('button', { name: 'Start a new chat' }).click();
  await expect(page).toHaveURL('/chat');
  await expect(page.getByRole('textbox')).toBeFocused();
});

test('chat works in memory when local storage is blocked', async ({ page }) => {
  await mockSignedInSession(page);
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
  });
  await page.goto('/chat');
  await expect(
    page.getByText(
      'Browser storage is unavailable. Your conversations will only last for this visit.',
    ),
  ).toBeVisible();
  await page.getByRole('textbox').fill('A temporary message');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Not sent · this visit only')).toBeVisible();
  await expect(page.locator('.message-body')).toHaveText('A temporary message');
});

test('long messages stay within the page and the message area scrolls', async ({ page }) => {
  await mockSignedInSession(page);
  await page.goto('/chat');
  const input = page.getByRole('textbox');
  await input.fill('LongMessage'.repeat(160));
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop response' })).toHaveCount(0);
  await input.fill(
    Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of the conversation.`).join('\n'),
  );
  await input.press('Enter');
  await expect(page.getByRole('article', { name: 'Your message', exact: true })).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect
    .poll(() => page.locator('.message-scroll-area').evaluate((area) => area.scrollTop > 0))
    .toBe(true);
  await expect(page.getByRole('button', { name: 'Send message' })).toBeInViewport();
  await page.locator('.message-scroll-area').evaluate((area) => {
    area.scrollTo({ top: 0, behavior: 'instant' });
  });
  await expect(page.getByRole('button', { name: 'Scroll to latest message' })).toBeVisible();
  await page.getByRole('button', { name: 'Scroll to latest message' }).click();
  await expect
    .poll(() =>
      page
        .locator('.message-scroll-area')
        .evaluate((area) => area.scrollHeight - area.scrollTop - area.clientHeight),
    )
    .toBeLessThan(100);
});

test('message text is rendered safely and populated chat meets accessibility checks', async ({
  page,
}) => {
  await mockSignedInSession(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/chat');
  const content = '<img src=x onerror="alert(1)"> & a plain text message';
  await page.getByRole('textbox').fill(content);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.message-body')).toHaveText(content);
  await expect(page.locator('.message-body img')).toHaveCount(0);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
