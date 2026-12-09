import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const preferenceKey = 'priyogpt.appearance.v1';
const routes = ['/', '/appearance', '/about', '/chat', '/chat/missing', '/not-found'];
const modeButton = (page: Page) =>
  page.getByRole('button', { name: /Switch to (dark|light) mode/ });

async function audit(page: Page, label: string) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations, label).toEqual([]);
}

test('one circular toggle switches both ways on every route without navigating', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  for (const route of routes) {
    await page.goto(route);
    const button = modeButton(page);
    await expect(button).toHaveCount(1);
    await expect(button).toBeInViewport();
    const size = (await button.boundingBox())!;
    expect(size.width).toBe(36);
    expect(size.height).toBe(size.width);
    await expect(button).toHaveCSS('border-radius', '50%');
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(button).toHaveAccessibleName('Switch to light mode');
    await expect(page.locator('html')).toHaveCSS('--page', '#1b1812');
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveCSS('--page', '#fbf8f1');
    await expect(page).toHaveURL(route);
  }
});

test('selected mode persists across routes, refreshes and browser history', async ({ page }) => {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'theme-test-user',
          username: 'theme_tester',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'theme-test-csrf',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
    }),
  );
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await modeButton(page).click();
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(modeButton(page)).toHaveAccessibleName('Switch to light mode');
  await page.getByRole('textbox').fill('A conversation keeps its mode.');
  await page.getByRole('button', { name: 'Send message' }).click();
  const conversationUrl = page.url();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await modeButton(page).click();
  await expect(page.locator('.message-body')).toHaveText('A conversation keeps its mode.');
  await expect(page).toHaveURL(conversationUrl);
  await page.goBack();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.goForward();
  await expect(page).toHaveURL(conversationUrl);
  await page.reload();
  await expect(modeButton(page)).toHaveAccessibleName('Switch to dark mode');
});

test('device mode is respected until the user chooses a mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(modeButton(page)).toHaveAccessibleName('Switch to light mode');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(modeButton(page)).toHaveAccessibleName('Switch to dark mode');
  await modeButton(page).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
});

test('the toggle supports the keyboard and both reduced-motion preferences', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/appearance');
  const button = modeButton(page);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAccessibleName('Switch to light mode');
  await expect(button).toBeFocused();
  await expect(button.locator('.theme-toggle-moon')).toHaveCSS('opacity', '1');
  await expect(button.locator('.theme-toggle-moon')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing');
  await page.keyboard.press('Space');
  await expect(button).toHaveAccessibleName('Switch to dark mode');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('switch', { name: 'Less motion' }).click();
  await button.click();
  await expect(button.locator('.theme-toggle-moon')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing');
});

test('old palettes become Golden without losing the mode, glass or motion preferences', async ({
  page,
}) => {
  await page.goto('/appearance');
  for (const palette of ['lavender', 'rose', 'sand', 'sage', 'golden']) {
    await page.evaluate(
      ({ key, palette }) => {
        localStorage.setItem(
          key,
          JSON.stringify({ palette, theme: 'dark', glass: 82, softness: 31, reducedMotion: true }),
        );
      },
      { key: preferenceKey, palette },
    );
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
    await expect(page.locator('html')).toHaveCSS('--accent', '#e0ba66');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('slider', { name: 'Transparency' })).toHaveValue('82');
    await expect(page.getByRole('slider', { name: 'Softness' })).toHaveValue('31');
    await expect(page.getByRole('switch', { name: 'Less motion' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(page.locator('.palette-options, .theme-switcher')).toHaveCount(0);
    await expect(page.getByText(/Lavender|Rose|Sand|Find your palette/)).toHaveCount(0);
    await modeButton(page).click();
    expect(
      await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).palette, preferenceKey),
    ).toBeUndefined();
  }
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
  await page.reload();
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('global changes synchronize across tabs without losing glass settings', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/appearance');
  await page.getByRole('slider', { name: 'Transparency' }).fill('80');
  const second = await context.newPage();
  await second.goto('/chat');
  await modeButton(page).click();
  await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(second.locator('html')).toHaveCSS('--glass-alpha', '0.4');
  await modeButton(second).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('slider', { name: 'Transparency' })).toHaveValue('80');
  await second.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(
    theme + ': Golden colors apply before the app loads, even with a legacy palette',
    async ({ page }) => {
      await page.addInitScript(
        ({ key, theme }) => {
          localStorage.setItem(key, JSON.stringify({ theme, palette: 'rose' }));
        },
        { key: preferenceKey, theme },
      );
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/assets/*.js', async (route) => {
        await gate;
        await route.continue();
      });
      try {
        await page.goto('/appearance', { waitUntil: 'commit' });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
        await expect(page.locator('html')).toHaveCSS(
          'background-color',
          theme === 'dark' ? 'rgb(27, 24, 18)' : 'rgb(251, 248, 241)',
        );
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
          'content',
          theme === 'dark' ? '#1b1812' : '#fbf8f1',
        );
        await expect(page.locator('#root')).toBeEmpty();
      } finally {
        release();
      }
      await expect(modeButton(page)).toBeVisible();
      await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing');
    },
  );

  test(
    theme + ': every page, conversation and mobile overlay remains accessible',
    async ({ page }, testInfo) => {
      test.setTimeout(90000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(modeButton(page)).toBeInViewport();
        await audit(page, theme + ' ' + route);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
      }
      await page.route('**/api/auth/session', (route) =>
        route.fulfill({
          json: {
            user: {
              id: 'theme-audit-user',
              username: 'theme_auditor',
              role: 'user',
              createdAt: new Date().toISOString(),
            },
            csrfToken: 'theme-audit-csrf',
          },
        }),
      );
      await page.route('**/api/usage', (route) =>
        route.fulfill({
          json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
        }),
      );
      await page.goto('/chat');
      await page.getByRole('textbox').fill('A saved message in this theme.');
      await page.getByRole('button', { name: 'Send message' }).click();
      await audit(page, theme + ' populated chat');
      if (testInfo.project.name === 'mobile') {
        await page.getByRole('button', { name: 'Open chat history' }).click();
        await expect(page.getByRole('dialog', { name: 'Chat sidebar' })).toBeVisible();
        const drawerButton = page
          .getByRole('dialog', { name: 'Chat sidebar' })
          .getByRole('button', {
            name: /Switch to (dark|light) mode/,
          });
        await expect(drawerButton).toHaveCount(1);
        await expect(page.locator('.chat-workspace')).toHaveAttribute('inert', '');
        await drawerButton.click();
        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          theme === 'dark' ? 'light' : 'dark',
        );
        await drawerButton.click();
        await audit(page, theme + ' mobile sidebar');
        await page.keyboard.press('Escape');
        await page.goto('/');
        await page.getByRole('button', { name: 'Open navigation' }).click();
        await expect(modeButton(page)).toBeInViewport();
        await audit(page, theme + ' mobile navigation');
      }
      expect(errors).toEqual([]);
    },
  );

  test(
    theme + ': Golden controls remain readable at both transparency extremes',
    async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto('/appearance');
      for (const value of ['0', '100']) {
        await page.getByRole('slider', { name: 'Transparency' }).fill(value);
        await page.getByRole('slider', { name: 'Softness' }).fill(value);
        await audit(page, theme + ' Golden transparency ' + value);
      }
    },
  );
}

test('the toggle fits narrow mobile and tablet headers on every route', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const widths = testInfo.project.name === 'mobile' ? [320, 370, 375, 390] : [760, 768, 900, 1024];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(route);
      const button = modeButton(page);
      await expect(button).toBeInViewport();
      const hit = await button.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return element.contains(
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
        );
      });
      expect(hit, route + ' at ' + width).toBe(true);
      const fits = await page.locator('header').evaluate((header) => {
        const rect = header.getBoundingClientRect();
        return Array.from(header.querySelectorAll('button, a'))
          .filter((el) => el.getClientRects().length)
          .every((el) => {
            const child = el.getBoundingClientRect();
            return child.left >= rect.left && child.right <= rect.right + 1;
          });
      });
      expect(fits, route + ' header at ' + width).toBe(true);
    }
  }
});

test('blocked storage keeps the global control functional', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/appearance');
  await expect(modeButton(page)).toHaveAccessibleName('Switch to light mode');
  await modeButton(page).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByText('Applied for this visit. Device storage unavailable.')).toBeVisible();
});

test('dark ash navigation preserves Golden and cleans up on a device-mode change', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.locator('.hero-actions a[href="/chat"]').click();
  await expect(page.locator('.ash-transition')).toHaveAttribute('data-phase', 'dissolving');
  await expect(page.locator('.ash-frozen-frame')).toHaveCSS('background-color', 'rgb(27, 24, 18)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(modeButton(page)).toBeEnabled();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await page.goForward();
  await expect(page).toHaveURL('/chat');
});

test('existing user and assistant messages remain accessible in both modes', async ({ page }) => {
  await page.addInitScript(() => {
    const date = '2026-11-12T06:00:00.000Z';
    localStorage.setItem(
      'priyogpt.conversations.v1',
      JSON.stringify([
        {
          id: 'theme-fixture',
          title: 'Theme test fixture',
          createdAt: date,
          updatedAt: date,
          messages: [
            {
              id: 'user-fixture',
              role: 'user',
              content: 'A saved user message.',
              createdAt: date,
              delivery: 'sent',
            },
            {
              id: 'assistant-fixture',
              role: 'assistant',
              content: 'A saved assistant message for theme testing.',
              createdAt: date,
              delivery: 'sent',
            },
          ],
        },
      ]),
    );
  });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/chat/theme-fixture');
    await expect(
      page.getByRole('article', { name: 'PriyoGPT response', exact: true }),
    ).toBeVisible();
    await audit(page, colorScheme + ' saved user and assistant messages');
  }
});
