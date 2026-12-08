import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('real account lifecycle, server usage, cross-tab restoration and Sage modes', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const username = 'account_' + testInfo.project.name + '_' + Date.now().toString(36);
  const password = 'browser-only testing passphrase';
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.getByText('Signed in as ' + username + '.')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(page.getByText('1,000 of 1,000 credits')).toBeVisible();
  await page.getByRole('button', { name: 'View usage history' }).click();
  await expect(page.getByText('No AI usage yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Signed in as ' + username + '.')).toBeVisible();
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: {
          code: 'UNAVAILABLE',
          message: 'The account service is unavailable. Please try again.',
        },
      }),
    }),
  );
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('alert')).toContainText('The account service is unavailable.');
  await expect(page.getByText('Signed in as ' + username + '.')).toBeVisible();
  await page.unroute('**/api/auth/session');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath('account-' + theme + '.png'),
      fullPage: true,
    });
  }
  expect(
    await page.evaluate(() =>
      Object.entries(localStorage).some(
        ([key, value]) =>
          /session|password|csrf|api.key/i.test(key) || value.includes('browser-only'),
      ),
    ),
  ).toBe(false);
  const cookies = await context.cookies();
  const session = cookies.find((cookie) => cookie.name === 'priyogpt_session');
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe('Strict');
  expect(await page.evaluate(() => document.cookie)).not.toContain('priyogpt_session');

  const second = await context.newPage();
  await second.goto('/account');
  await expect(second.getByText('Signed in as ' + username + '.')).toBeVisible();
  await page.getByLabel('Current password', { exact: true }).fill(password);
  await page.getByLabel('New password', { exact: true }).fill(password + ' updated');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();
  await expect(
    page.getByText('Password updated. Other sessions have been signed out.'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Open chat', exact: true }).click();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('link', { name: 'Usage details' }).click();
  await expect(page.getByText('Signed in as ' + username + '.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page.getByRole('button', { name: 'Sign in to PriyoGPT' })).toBeVisible();
  await expect(second.getByRole('button', { name: 'Sign in to PriyoGPT' })).toBeVisible();
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in to PriyoGPT' }).click();
  await expect(page.getByRole('alert')).toHaveText('The username or password is incorrect.');
  await page.getByLabel('Password', { exact: true }).fill(password + ' updated');
  await page.getByRole('button', { name: 'Sign in to PriyoGPT' }).click();
  await expect(page.getByText('Signed in as ' + username + '.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in to PriyoGPT' })).toBeVisible();
  await second.close();
  expect(errors).toEqual([]);
});

test('account service failures are clear and guest forms remain accessible', async ({ page }) => {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: {
          code: 'UNAVAILABLE',
          message: 'The account service is unavailable. Please try again.',
        },
      }),
    }),
  );
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/account');
  await expect(page.getByRole('alert')).toContainText('The account service is unavailable.');
  await page.unroute('**/api/auth/session');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Switch to light mode' }).click();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  }
  await expect(
    page.getByText(/Older unsent browser drafts are not uploaded automatically/),
  ).toBeVisible();
});
