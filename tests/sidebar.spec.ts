import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function seedHistory(page: Page) {
  await page.addInitScript(() => {
    const titles = [
      'A thoughtful plan for the week ahead',
      'LongConversationTitleWithoutAnySpaces'.repeat(3).slice(0, 70),
      'Finding a little room for a new idea',
      'Notes from yesterday',
      'A quieter approach to the next project',
      'An earlier conversation worth keeping',
    ];
    const ages = [0, 0, 0, 1, 3, 14];
    const conversations = Array.from({ length: 45 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (ages[index] ?? 14 + index));
      const timestamp = date.toISOString();
      return {
        id: `sidebar-${index}`,
        title: titles[index] ?? `A saved conversation, number ${index + 1}`,
        createdAt: timestamp,
        updatedAt: timestamp,
        messages: [
          {
            id: `sidebar-message-${index}`,
            role: 'user',
            content: `Saved message ${index + 1}.`,
            createdAt: timestamp,
            delivery: 'sent',
          },
        ],
      };
    });
    localStorage.setItem('priyogpt.conversations.v1', JSON.stringify(conversations));
    localStorage.setItem(
      'priyogpt.conversations.v1.user.sidebar-account',
      JSON.stringify(conversations),
    );
  });
}

async function showHistory(page: Page) {
  if ((page.viewportSize()?.width ?? 1440) <= 900) {
    await page.getByRole('button', { name: 'Open chat history' }).click();
  }
  await expect(page.locator('.chat-sidebar')).toBeInViewport();
}

async function showAccountFixture(page: Page) {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'sidebar-account',
          username: 'sage_user',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'sidebar-test-token',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 8, remaining: '800', allocated: '10000', lowUsage: true },
    }),
  );
}

test('Golden history fits desktop, tablet and narrow mobile in both modes', async ({
  page,
}, testInfo) => {
  test.setTimeout(90000);
  await seedHistory(page);
  const widths = testInfo.project.name === 'mobile' ? [320, 390, 768, 900] : [901, 1024, 1440];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/chat/sidebar-1');
      await showHistory(page);
      const sidebar = page.locator('.chat-sidebar');
      const history = page.getByRole('navigation', { name: 'Conversation history' });
      await expect(history.getByRole('link')).toHaveCount(45);
      await expect(history.getByRole('heading')).toHaveText([
        'Today',
        'Yesterday',
        'Previous 7 days',
        'Earlier',
      ]);
      const active = history.locator('[aria-current="page"]');
      await expect(active).toBeInViewport();
      await expect(active).toHaveAttribute('title', /LongConversationTitle/);
      expect(
        await active
          .locator('span')
          .first()
          .evaluate((title) => title.scrollWidth > title.clientWidth),
      ).toBe(true);
      await expect(
        sidebar.getByRole('link', { name: 'Sign in / Create account' }),
      ).toBeInViewport();
      await expect(sidebar.getByRole('link', { name: 'By Priyojit Sarkar' })).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      expect(await sidebar.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
      expect(await history.evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true);
      const fits = await sidebar.locator('.chat-brand-row').evaluate((row) => {
        const panel = row.closest('aside')!.getBoundingClientRect();
        return Array.from(row.querySelectorAll('a, button'))
          .filter((element) => element.getClientRects().length)
          .every((element) => {
            const bounds = element.getBoundingClientRect();
            return bounds.left >= panel.left && bounds.right <= panel.right;
          });
      });
      expect(fits).toBe(true);
      if (width === 390 || width === 1440) {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: testInfo.outputPath(`sidebar-${colorScheme}-${width}.png`) });
        const audit = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(audit.violations).toEqual([]);
      }
      if (width <= 900) {
        await page.keyboard.press('Escape');
        await expect(sidebar).toBeHidden();
        await expect(page.getByRole('textbox', { name: 'Message PriyoGPT' })).toBeInViewport();
      }
    }
  }
});

test('switching and reopening history preserves saved chats and per-conversation drafts', async ({
  page,
}) => {
  await seedHistory(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/chat/sidebar-0');
  const stored = await page.evaluate(() => localStorage.getItem('priyogpt.conversations.v1'));
  await page.getByRole('textbox').fill('Keep this thought for the first conversation.');
  await showHistory(page);
  await page.locator('.history-link[href="/chat/sidebar-44"]').click();
  await expect(page).toHaveURL('/chat/sidebar-44');
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.locator('.message-body')).toHaveText('Saved message 45.');
  await expect(page.getByRole('textbox')).toHaveValue('');
  await page.getByRole('textbox').fill('A separate draft for the older conversation.');
  await showHistory(page);
  await expect(page.locator('.history-link[aria-current="page"]')).toBeInViewport();
  await page.locator('.history-link[href="/chat/sidebar-0"]').click();
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.locator('.message-body')).toHaveText('Saved message 1.');
  await expect(page.getByRole('textbox')).toHaveValue(
    'Keep this thought for the first conversation.',
  );
  expect(await page.evaluate(() => localStorage.getItem('priyogpt.conversations.v1'))).toBe(stored);
  await showHistory(page);
  await page
    .locator('.chat-sidebar')
    .getByRole('button', { name: 'New chat', exact: true })
    .click();
  await expect(page).toHaveURL('/chat');
  await expect(page.getByRole('textbox')).toHaveValue('');
  await expect(page.getByRole('textbox')).toBeFocused();
});

test('mobile drawer animates both ways, traps focus and recovers on desktop resize', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Existing mobile collapse and expand behavior');
  await seedHistory(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/chat/sidebar-0');
  const sidebar = page.locator('.chat-sidebar');
  const backdrop = page.locator('.sidebar-backdrop');
  await expect(sidebar).toBeHidden();
  await expect(sidebar).toHaveAttribute('inert', '');
  await showHistory(page);
  await expect(sidebar).not.toHaveAttribute('inert', '');
  await expect(sidebar).toHaveCSS('transition-duration', '0.32s, 0s');
  await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toBeFocused();
  const first = sidebar.getByRole('link', { name: 'PriyoGPT home' });
  const last = sidebar.getByRole('link', { name: 'By Priyojit Sarkar' });
  await last.focus();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open chat history' })).toBeFocused();
  await expect(sidebar).toBeHidden();
  await expect(backdrop).toBeHidden();
  await expect(backdrop).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('sidebar-collapsed-mobile.png') });
  await showHistory(page);
  await backdrop.click({ position: { x: 380, y: 420 } });
  await expect(sidebar).toBeHidden();
  await showHistory(page);
  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.chat-workspace')).not.toHaveAttribute('inert', '');
  await expect(sidebar).toBeInViewport();
  await expect(sidebar).not.toHaveAttribute('inert', '');
  await expect(backdrop).toBeHidden();
  await expect(page.getByRole('button', { name: /Switch to (dark|light) mode/ })).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).toBeHidden();
  await showHistory(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sidebar).toHaveCSS('transition-duration', '0s');
  await page.keyboard.press('Escape');
  await expect(sidebar).toBeHidden();
});

test('account and credit links remain reachable with long history on a short screen', async ({
  page,
}, testInfo) => {
  await seedHistory(page);
  await showAccountFixture(page);
  await page.setViewportSize({
    width: testInfo.project.name === 'mobile' ? 320 : 1024,
    height: 480,
  });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/chat/sidebar-0');
    await showHistory(page);
    const sidebar = page.locator('.chat-sidebar');
    const history = page.locator('.chat-history');
    await expect(history.getByRole('link')).toHaveCount(45);
    await expect(sidebar.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '8');
    await expect(sidebar.getByRole('status')).toContainText('Your credits are running low.');
    expect((await history.boundingBox())!.height).toBeGreaterThan(60);
    for (const name of ['Usage details', 'Your account', 'By Priyojit Sarkar']) {
      const link = sidebar.getByRole('link', { name });
      await link.focus();
      await expect(link).toBeInViewport();
    }
    expect(await sidebar.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`sidebar-short-account-${colorScheme}.png`),
    });
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  }
});

test('search, rename and delete stay keyboard friendly and persist', async ({ page }) => {
  await seedHistory(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/chat/sidebar-0');
  await showHistory(page);
  const sidebar = page.locator('.chat-sidebar');
  const history = page.getByRole('navigation', { name: 'Conversation history' });
  await expect(history.getByRole('link')).toHaveCount(45);
  const reveal = async (href: string) => {
    if ((page.viewportSize()?.width ?? 1440) <= 900) return;
    await sidebar
      .locator('.history-item')
      .filter({ has: page.locator(`.history-link[href="${href}"]`) })
      .hover();
  };

  await sidebar.getByRole('button', { name: 'Search conversations' }).click();
  const search = page.getByRole('searchbox', { name: 'Search conversations' });
  await expect(search).toBeFocused();
  await search.fill('yesterday');
  await expect(history.getByRole('link')).toHaveCount(1);
  await expect(history.getByRole('link', { name: 'Notes from yesterday' })).toBeVisible();
  await expect(sidebar.locator('.history-count')).toHaveText('1/45');
  await search.fill('no such conversation');
  await expect(history.getByRole('link')).toHaveCount(0);
  await expect(sidebar.getByText('No conversations match.')).toBeVisible();
  await sidebar.locator('.history-clear-search').click();
  await expect(history.getByRole('link')).toHaveCount(45);
  await expect(search).toBeFocused();
  await expect(sidebar.locator('.history-count')).toHaveText('45');
  if ((page.viewportSize()?.width ?? 1440) <= 900) {
    await page.keyboard.press('Escape');
    await expect(sidebar).toBeVisible();
  }

  await reveal('/chat/sidebar-2');
  await sidebar.getByRole('button', { name: 'Rename Finding a little room for a new idea' }).click();
  const rename = page.getByRole('textbox', { name: 'Rename Finding a little room for a new idea' });
  await expect(rename).toBeFocused();
  await rename.fill('A renamed idea worth keeping');
  await rename.press('Enter');
  await expect(
    history.getByRole('link', { name: 'A renamed idea worth keeping' }),
  ).toHaveCount(1);
  await expect(page.locator('.history-link[href="/chat/sidebar-2"]')).toBeFocused();
  const renamed = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('priyogpt.conversations.v1')!),
  );
  expect(renamed.find((item: { id: string }) => item.id === 'sidebar-2').title).toBe(
    'A renamed idea worth keeping',
  );

  await reveal('/chat/sidebar-3');
  await sidebar.getByRole('button', { name: 'Delete Notes from yesterday' }).click();
  const confirm = sidebar.getByRole('group', { name: 'Delete conversation: Notes from yesterday' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(history.getByRole('link', { name: 'Notes from yesterday' })).toBeVisible();
  await reveal('/chat/sidebar-3');
  await sidebar.getByRole('button', { name: 'Delete Notes from yesterday' }).click();
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(history.getByRole('link')).toHaveCount(44);
  await expect(history.getByRole('link', { name: 'Notes from yesterday' })).toHaveCount(0);

  await reveal('/chat/sidebar-0');
  await sidebar.getByRole('button', { name: 'Delete A thoughtful plan for the week ahead' }).click();
  await sidebar
    .getByRole('group', { name: 'Delete conversation: A thoughtful plan for the week ahead' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(page).toHaveURL('/chat');
  await expect(page.locator('.history-link[href="/chat/sidebar-0"]')).toHaveCount(0);
  await expect(history.getByRole('link')).toHaveCount(43);
  const remaining = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('priyogpt.conversations.v1')!),
  );
  expect(remaining).toHaveLength(43);
  expect(remaining.some((item: { id: string }) => item.id === 'sidebar-0')).toBe(false);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('empty history remains keyboard accessible beside credits on a short screen', async ({
  page,
}, testInfo) => {
  await showAccountFixture(page);
  await page.setViewportSize({
    width: testInfo.project.name === 'mobile' ? 320 : 1024,
    height: 480,
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/chat');
  await expect(page.locator('.chat-sidebar .usage-track')).toHaveCount(1);
  await showHistory(page);
  const history = page.getByRole('navigation', { name: 'Conversation history' });
  await expect(history.getByRole('link')).toHaveCount(0);
  await expect(history).toHaveAttribute('tabindex', '0');
  await history.focus();
  await expect(history).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => history.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
});
