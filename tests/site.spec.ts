import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('pages render, navigation works, and browser history restores a route', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveTitle('PriyoGPT — Your space for AI conversations');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your questions.');
  const marquee = page.getByRole('region', { name: 'Crafted for thoughtful conversations.' });
  await expect(marquee).toBeVisible();
  await expect(marquee.getByRole('heading', { level: 3 })).toHaveCount(12);
  await page.evaluate(() => window.scrollTo(0, 320));
  await expect(page.locator('.home-page')).toHaveCSS('--page-scroll', /^(?!0$).+/);
  await marquee.getByRole('button', { name: 'Pause feature marquee' }).click();
  await expect(marquee).toHaveClass(/is-paused/);
  await marquee.getByRole('button', { name: 'Chat & AI' }).click();
  await expect(marquee.getByRole('heading', { level: 3 })).toHaveCount(6);
  await expect(marquee.getByRole('link', { name: 'Open workspace' })).toBeVisible();
  await marquee.getByRole('button', { name: 'All 12' }).click();
  await expect(marquee.getByRole('heading', { level: 3 })).toHaveCount(12);
  await page.getByRole('link', { name: 'Explore chat features' }).click();
  await expect(page).toHaveURL(/#experience$/);
  await expect(page.locator('#experience')).toBeFocused();
  await page.getByRole('link', { name: 'Customize your chat' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Make yourself at home.');
  await expect(page.locator('#root main')).toBeFocused();
  await page.getByRole('link', { name: 'Priyojit Sarkar', exact: true }).click();
  await expect(page).toHaveURL('/about');
  await expect(page.getByRole('heading', { name: 'Priyojit Sarkar' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/appearance');
  await expect(page.getByRole('slider', { name: 'Transparency' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('appearance persists across routes and reloads, and reset restores defaults', async ({
  page,
}) => {
  await page.goto('/appearance');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
  const transparency = page.getByRole('slider', { name: 'Transparency' });
  await transparency.fill('82');
  await page.getByRole('slider', { name: 'Softness' }).fill('31');
  await page.getByRole('switch', { name: 'Less motion' }).click();
  await page.getByRole('link', { name: 'Feel the difference' }).click();
  await expect(
    page.getByRole('link', { name: 'Golden design. Customize glass and motion' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
  await page.goto('/appearance');
  await expect(transparency).toHaveValue('82');
  await expect(page.getByRole('slider', { name: 'Softness' })).toHaveValue('31');
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
  await expect(transparency).toHaveValue('65');
  await expect(page.getByRole('slider', { name: 'Softness' })).toHaveValue('60');
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
});

test('glass sliders respond to keyboard input', async ({ page }) => {
  await page.goto('/appearance');
  const transparency = page.getByRole('slider', { name: 'Transparency' });
  await transparency.focus();
  await page.keyboard.press('ArrowRight');
  await expect(transparency).toHaveValue('66');
  await page.keyboard.press('Home');
  await expect(transparency).toHaveValue('0');
  await page.keyboard.press('End');
  await expect(transparency).toHaveValue('100');
  await expect(page.locator('html')).toHaveCSS('--glass-alpha', '0.3');
});

test('reduced motion follows both the device and explicit preference', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.sculpture-stage')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.marquee-group[aria-hidden="true"]').first()).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.sculpture-stage')).toHaveCSS('animation-name', 'float');
  await expect(page.locator('.marquee-group[aria-hidden="true"]').first()).toBeVisible();
  await page.goto('/appearance');
  await page.getByRole('switch', { name: 'Less motion' }).click();
  await expect(page.locator('.appearance-preview > .glass-bloom')).toHaveCSS(
    'animation-name',
    'none',
  );
});

test('malformed stored preferences recover without crashing', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('priyogpt.appearance.v1', '{invalid JSON');
  });
  await page.goto('/appearance');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
  await expect(page.getByRole('slider', { name: 'Transparency' })).toHaveValue('65');
});

test('out of range and unrecognized stored values are normalized', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'priyogpt.appearance.v1',
      JSON.stringify({ palette: 'neon', glass: 500, softness: -5, reducedMotion: 'false' }),
    );
  });
  await page.goto('/appearance');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'golden');
  await expect(page.getByRole('slider', { name: 'Transparency' })).toHaveValue('100');
  await expect(page.getByRole('slider', { name: 'Softness' })).toHaveValue('0');
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
});

test('storage failure keeps controls functional and reports that changes are temporary', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage blocked', 'SecurityError');
    };
  });
  await page.goto('/appearance');
  await page.getByRole('slider', { name: 'Transparency' }).fill('80');
  await expect(page.getByRole('slider', { name: 'Transparency' })).toHaveValue('80');
  await expect(page.getByText('Applied for this visit. Device storage unavailable.')).toBeVisible();
});

test('mobile navigation opens, closes with Escape, and navigates', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Mobile-specific navigation');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation', { name: 'Mobile navigation' })
    .getByRole('link', { name: 'About' })
    .click();
  await expect(page).toHaveURL('/about');
  await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('all pages fit the viewport without horizontal scrolling', async ({ page }, testInfo) => {
  const widths = testInfo.project.name === 'mobile' ? [320, 390, 760] : [768, 1024, 1440, 1920];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/', '/appearance', '/about', '/chat', '/does-not-exist']) {
      await page.goto(route);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow, `Horizontal overflow at ${width}px on ${route}`).toBe(false);
    }
  }
});

test('unknown routes offer a working return to the overview', async ({ page }) => {
  await page.goto('/a-missing-page');
  await expect(page).toHaveTitle('Page not found — PriyoGPT');
  await page.getByRole('link', { name: 'Back to PriyoGPT' }).click();
  await expect(page).toHaveURL('/');
});

test('pages pass WCAG 2.2 AA automated accessibility checks', async ({ page }) => {
  for (const route of ['/', '/appearance', '/about', '/chat', '/not-found']) {
    await page.goto(route);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, `Accessibility issues on ${route}`).toEqual([]);
  }
});

test('Golden keeps appearance controls accessible at glass extremes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/appearance');
  for (const transparency of ['0', '100']) {
    await page.getByRole('slider', { name: 'Transparency' }).fill(transparency);
    await page.getByRole('slider', { name: 'Softness' }).fill('0');
    const results = await new AxeBuilder({ page }).withTags(['wcag2aa']).analyze();
    expect(results.violations, `Contrast issues at transparency ${transparency}`).toEqual([]);
  }
});

test('sticky header strengthens backdrop over scrolled headings, custom cursor stays active on controls, and Appearance clarifies Golden', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const header = page.locator('.site-header');
  await expect(header).not.toHaveClass(/is-scrolled/);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(header).toHaveClass(/is-scrolled/);
  const backdrop = await header.evaluate((node) => getComputedStyle(node).backdropFilter);
  expect(backdrop).toContain('blur(28px)');

  if (testInfo.project.name === 'desktop') {
    await page.mouse.move(20, 200);
    const cursor = page.locator('.custom-cursor');
    await expect(cursor).toHaveClass(/is-visible/);
    await expect(cursor).not.toHaveClass(/is-hover/);
    const button = page.getByRole('button', { name: 'Chat & AI' });
    await button.hover();
    await expect(cursor).toHaveClass(/is-visible/);
    await expect(cursor).toHaveClass(/is-hover/);
    await expect(page.locator('html')).not.toHaveAttribute('data-cursor-native', 'true');
    await expect(button).toHaveCSS('cursor', 'none');
    await page.mouse.down();
    await expect(cursor).toHaveClass(/is-down/);
    await page.mouse.up();
    await expect(cursor).not.toHaveClass(/is-down/);
  }

  await page.goto('/appearance');
  await expect(page.locator('.preview-palette-label')).toHaveText('Signature palette · Golden');
  await expect(page.locator('.preview-footnote')).toContainText('more themes coming soon');
  await expect(page.getByRole('radio')).toHaveCount(0);
});
