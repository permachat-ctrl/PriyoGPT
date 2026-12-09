import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('enabled chat streams, retries gateway errors, changes model and refreshes real usage', async ({
  page,
}, testInfo) => {
  test.setTimeout(90000);
  const username = 'generation_' + testInfo.project.name + '_' + Date.now().toString(36);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill('A test-only generation passphrase');
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.getByText('Signed in as ' + username + '.')).toBeVisible();
  await page.getByRole('link', { name: 'Open chat', exact: true }).click();
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.getByText('AI enabled', { exact: true })).toBeVisible();
  const sent: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/generate')) sent.push(request.postDataJSON());
  });
  await page.getByRole('combobox', { name: /AI model/ }).click();
  await page.getByRole('option', { name: 'PriyoGPT Max', exact: true }).click();
  await page.getByRole('textbox').fill('Fail once ' + username);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'The AI gateway could not be reached. Start the gateway and try again.',
  );
  await expect(page.getByText('Request failed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByRole('article', { name: 'PriyoGPT Max response', exact: true }),
  ).toContainText('Test gateway response for max.');
  await expect(page.getByRole('button', { name: 'Stop response' })).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Your message', exact: true })).toHaveCount(1);
  expect(sent).toHaveLength(2);
  expect(sent[0].model).toBe('max');
  expect(sent[1].message).toEqual(sent[0].message);
  expect(JSON.stringify(sent)).not.toMatch(
    /test-only-key|gpt-4\.1|claude-opus|gemini-4|creditsMicro|password/,
  );
  const conversationUrl = page.url();
  await page.reload();
  await expect(page.getByRole('combobox', { name: /AI model/ })).toContainText('PriyoGPT Max');
  await expect(
    page.getByRole('article', { name: 'PriyoGPT Max response', exact: true }),
  ).toBeVisible();
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(audit.violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath('enabled-chat-' + theme + '.png'),
      fullPage: true,
    });
  }
  await page.getByRole('combobox', { name: /AI model/ }).click();
  await page.getByRole('option', { name: 'PriyoGPT Pro', exact: true }).click();
  await page.getByRole('textbox').fill('A follow-up fixture');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(
    page.getByRole('article', { name: 'PriyoGPT Pro response', exact: true }),
  ).toBeVisible();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '99.87');
  await page.getByRole('link', { name: 'Usage details' }).click();
  await expect(page.getByText('1.233 credits', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in to PriyoGPT' })).toBeVisible();
  await page.goto(conversationUrl);
  await expect(page.getByRole('heading', { name: 'This chat isn’t here.' })).toBeVisible();
});

test('a stopped or failed stream keeps partial text and allows an explicit retry', async ({
  page,
}) => {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'generation-retry-user',
          username: 'retry_tester',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'retry-test-csrf',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
    }),
  );
  // Test-only transport fixture: never included in the application or used as a production response.
  await page.route('**/api/generate', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"type":"delta","text":"Partial test response"}\n\ndata: {"type":"error","code":"AI_STREAM_INTERRUPTED","message":"The gateway connection was interrupted."}\n\n',
    }),
  );
  await page.goto('/chat');
  await page.getByRole('textbox').fill('Stream error fixture');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('alert')).toContainText('The gateway connection was interrupted.');
  await expect(page.getByText('Response incomplete.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await page.unroute('**/api/generate');
  await page.route('**/api/generate', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route
      .fulfill({
        contentType: 'text/event-stream',
        body: 'data: {"type":"delta","text":"Too late"}\n\ndata: {"type":"done"}\n\n',
      })
      .catch(() => {});
  });
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await expect(page.getByText('Response stopped.', { exact: true })).toBeVisible();
  await expect(page.getByText('Too late', { exact: true })).toHaveCount(0);
});
