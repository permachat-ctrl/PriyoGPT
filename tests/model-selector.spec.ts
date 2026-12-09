import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const control = (page: Page) => page.getByRole('combobox', { name: /AI model/ });
const panel = (page: Page) => page.locator('.model-selector-panel');
const option = (page: Page, name: string) => page.getByRole('option', { name, exact: true });

async function settled(page: Page) {
  await panel(page).evaluate(async (element) => {
    await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
  });
}

test('three glass model rows select the real controlled value and remain accessible in both Sage modes', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/chat');
  await expect(page.locator('select')).toHaveCount(0);
  await expect(control(page)).toContainText('PriyoGPT');
  await control(page).click();
  await expect(page.getByRole('option')).toHaveCount(3);
  await expect(option(page, 'PriyoGPT')).toHaveAttribute('aria-selected', 'true');
  await expect(option(page, 'PriyoGPT Pro')).toContainText(
    'Advanced programming, technical work and complex reasoning.',
  );
  await expect(option(page, 'PriyoGPT Max')).toContainText(
    'Most demanding reasoning, extensive analysis and complex tasks.',
  );
  await option(page, 'PriyoGPT Pro').click();
  await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT Pro');
  await expect(control(page)).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await control(page).click();
    await settled(page);
    await expect(option(page, 'PriyoGPT Pro')).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page)).not.toContainText(/gpt-5|gpt-6|agentrouter|API/i);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`model-selector-${theme}.png`),
      fullPage: true,
    });
    await control(page).press('Escape');
    await expect(panel(page)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('keyboard navigation previews without committing and supports arrows, Home, End, typeahead, Enter and Tab', async ({
  page,
}) => {
  await page.goto('/chat');
  await page.getByRole('textbox').fill('A draft stays untouched.');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/generate')) sent.push(request.url());
  });
  await control(page).focus();
  await control(page).press('Enter');
  await control(page).press('ArrowUp');
  await expect(option(page, 'PriyoGPT Max')).toHaveAttribute('data-active', 'true');
  await control(page).press('Home');
  await expect(option(page, 'PriyoGPT')).toHaveAttribute('data-active', 'true');
  await control(page).press('End');
  await expect(option(page, 'PriyoGPT Max')).toHaveAttribute('data-active', 'true');
  await control(page).press('Escape');
  await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT');
  await expect(control(page)).toBeFocused();
  await control(page).press('m');
  await expect(option(page, 'PriyoGPT Max')).toHaveAttribute('data-active', 'true');
  await control(page).press('Enter');
  await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT Max');
  await control(page).press('Space');
  await control(page).press('ArrowDown');
  await expect(option(page, 'PriyoGPT')).toHaveAttribute('data-active', 'true');
  await control(page).press('Tab');
  await expect(panel(page)).toHaveCount(0);
  await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT Max');
  await expect(page.getByRole('button', { name: 'Send message' })).toBeFocused();
  await expect(page.getByRole('textbox')).toHaveValue('A draft stays untouched.');
  expect(sent).toEqual([]);
});

test('outside clicks dismiss without choosing the highlighted row, and panel whitespace never selects', async ({
  page,
}) => {
  await page.goto('/chat');
  await control(page).click();
  await control(page).press('End');
  await panel(page).locator('.model-selector-heading').click();
  await expect(control(page)).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.workspace-title').click();
  await expect(panel(page)).toHaveCount(0);
  await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT');
  await page.getByRole('textbox').click();
  await expect(page.getByRole('textbox')).toBeFocused();
  await control(page).click();
  await control(page).press('ArrowDown');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT');
});

test('the panel stays inside narrow and short viewports, scrolls, and flips below a high anchor', async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  const widths = testInfo.project.name === 'mobile' ? [320, 390] : [768, 1440];
  await page.goto('/chat');
  for (const width of widths) {
    await page.setViewportSize({ width, height: 400 });
    await control(page).click();
    await settled(page);
    await expect(panel(page)).toHaveAttribute('data-side', 'top');
    const bounds = (await panel(page).boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(11);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 11);
    expect(bounds.y).toBeGreaterThanOrEqual(11);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(389);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await control(page).press('End');
    await expect(option(page, 'PriyoGPT Max')).toBeInViewport();
    await option(page, 'PriyoGPT Max').click();
    await expect(panel(page)).toHaveCount(0);
  }
  // Exercise the same placement calculation if a future composer/header puts the control higher up.
  await control(page).evaluate((element) => {
    const composer = element.closest<HTMLElement>('.chat-composer');
    if (composer) composer.style.backdropFilter = 'none';
    element.style.position = 'fixed';
    element.style.top = '16px';
    element.style.right = '8px';
  });
  await control(page).click();
  await settled(page);
  await expect(panel(page)).toHaveAttribute('data-side', 'bottom');
  const bounds = (await panel(page).boundingBox())!;
  expect(bounds.y).toBeGreaterThan(50);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(widths.at(-1)! - 11);
  await page.setViewportSize({ width: 375, height: 600 });
  await expect
    .poll(async () => {
      const box = (await panel(page).boundingBox())!;
      return box.x + box.width;
    })
    .toBeLessThanOrEqual(364);
});

test('disabled generation keeps the chosen model and prevents opening', async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requestedModel: string | undefined;
  await page.route('**/api/generate', async (route) => {
    requestedModel = route.request().postDataJSON().model;
    await waiting;
    await route
      .fulfill({
        contentType: 'text/event-stream',
        body: 'data: {"type":"delta","text":"Test-only response"}\n\ndata: {"type":"done"}\n\n',
      })
      .catch(() => {});
  });
  try {
    await page.route('**/api/auth/session', (route) =>
      route.fulfill({
        json: {
          user: {
            id: 'model-selector-user',
            username: 'model_tester',
            role: 'user',
            createdAt: new Date().toISOString(),
          },
          csrfToken: 'model-test-csrf',
        },
      }),
    );
    await page.route('**/api/usage', (route) =>
      route.fulfill({
        json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
      }),
    );
    await page.goto('/chat');
    await control(page).click();
    await option(page, 'PriyoGPT Max').click();
    await page.getByRole('textbox').fill('Test the selected model.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(control(page)).toBeDisabled();
    await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT Max');
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(() => requestedModel).toBe('max');
    await page.getByRole('button', { name: 'Stop response' }).click();
    await expect(control(page)).toBeEnabled();
    await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT Max');
  } finally {
    release();
  }
});

test('navigation and repeated dismissal remove the floating panel and its positioning observers', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/appearance');
  await page.locator('.header-cta').click();
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await page.evaluate(() => {
    const active = new Set<ResizeObserver>();
    const Observer = window.ResizeObserver;
    window.ResizeObserver = class extends Observer {
      observe(target: Element, options?: ResizeObserverOptions) {
        if (target.classList.contains('model-selector-panel')) active.add(this);
        super.observe(target, options);
      }
      disconnect() {
        active.delete(this);
        super.disconnect();
      }
    };
    Object.defineProperty(window, '__modelObservers', { get: () => active.size });
  });
  for (let index = 0; index < 3; index++) {
    await control(page).click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await control(page).press('Escape');
    await expect(panel(page)).toHaveCount(0);
    expect(await page.evaluate(() => Reflect.get(window, '__modelObservers'))).toBe(0);
  }
  await control(page).click();
  await page.goBack();
  await expect(page.locator('.ash-transition')).toHaveCount(0);
  await expect(panel(page)).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, '__modelObservers'))).toBe(0);
  await page.goForward();
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await control(page).click();
  await expect(page.getByRole('option')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('device and saved reduced-motion preferences suppress panel and icon motion', async ({
  page,
}) => {
  for (const setting of ['device', 'saved']) {
    await page.emulateMedia({ reducedMotion: setting === 'device' ? 'reduce' : 'no-preference' });
    await page.goto('/chat');
    if (setting === 'saved') {
      await page.evaluate(() =>
        localStorage.setItem('priyogpt.appearance.v1', JSON.stringify({ reducedMotion: true })),
      );
      await page.reload();
    }
    await control(page).click();
    await expect(panel(page)).toHaveCSS('animation-name', 'none');
    await expect(control(page).locator('.model-selector-chevron')).toHaveCSS(
      'transition-duration',
      '0s',
    );
    await option(page, 'PriyoGPT Pro').click();
    await expect(control(page)).toHaveAccessibleName('AI model PriyoGPT Pro');
    await expect(panel(page)).toHaveCount(0);
  }
});
