import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { messageFixture } from './support/message-fixture';

async function renderedFont(page: Page, selector: string, family: RegExp) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument');
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
    expect(
      fonts.some((font) => font.isCustomFont && family.test(font.familyName)),
      selector,
    ).toBe(true);
  } finally {
    await session.detach();
  }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`${colorScheme}: every page loads the local Anthropic Sans text and display fonts`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000);
    const externalFonts: string[] = [];
    const failedFonts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'font' && !request.url().startsWith('http://127.0.0.1:4173/'))
        externalFonts.push(request.url());
    });
    page.on('response', (response) => {
      // Conditional font requests can return 304; the browser reuses the local
      // cached font, whose actual rendering is checked through CDP below.
      if (
        response.request().resourceType() === 'font' &&
        !response.ok() &&
        response.status() !== 304
      )
        failedFonts.push(response.url());
    });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const route of [
      '/',
      '/appearance',
      '/about',
      '/account',
      '/chat',
      '/chat/missing',
      '/missing',
    ]) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await expect(page.locator('body')).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
        'font-family',
        /^"Anthropic Sans Display"/,
      );
      await renderedFont(page, '#root h1', /Anthropic Sans Display/);
      await renderedFont(page, '#root main p', /Anthropic Sans/);
      for (const control of await page.locator('#root button, #root input, #root textarea').all()) {
        await expect(control).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
      }
      const emphasis = page.locator('#root h1 em');
      if (await emphasis.count()) {
        await expect(emphasis).toHaveCSS('font-family', /^"Anthropic Sans Display"/);
        await renderedFont(page, '#root h1 em', /Anthropic Sans Display/);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(result.violations, route).toEqual([]);
      if (route === '/' || route === '/appearance' || route === '/about') {
        await page.screenshot({
          path: testInfo.outputPath(
            `typography-${colorScheme}-${route === '/' ? 'home' : route.slice(1)}.png`,
          ),
        });
      }
    }
    expect(externalFonts).toEqual([]);
    expect(failedFonts).toEqual([]);
    for (const font of ['JetBrains-Mono']) {
      const response = await page.request.get(`/fonts/licenses/${font}-OFL.txt`);
      expect(response.ok()).toBe(true);
      expect(await response.text()).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
    const notice = await page.request.get('/fonts/licenses/Anthropic-Sans-NOTICE.txt');
    expect(notice.ok()).toBe(true);
    expect(await notice.text()).toContain('Copyright 2025 Anthropic PBC');
  });

  test(`${colorScheme}: long replies, italic emphasis, quotes and code use their reading roles`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.addInitScript((conversation) => {
      localStorage.setItem('priyogpt.conversations.v1', JSON.stringify([conversation]));
    }, messageFixture);
    await page.goto('/chat/' + messageFixture.id);
    await page.evaluate(() => document.fonts.ready);
    const reply = page.getByRole('article', { name: 'PriyoGPT response', exact: true }).first();
    await expect(reply.locator('.message-body')).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
    await expect(reply.locator('h2')).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
    await expect(reply.locator('em')).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
    await expect(reply.locator('em')).toHaveCSS('font-style', 'italic');
    await renderedFont(page, '.message-markdown em', /Anthropic Sans Text/);
    await expect(reply.locator('blockquote')).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
    await renderedFont(page, '.message-markdown blockquote p', /Anthropic Sans Text/);
    await expect(reply.locator('pre')).toHaveCSS('font-family', /^"JetBrains Mono Variable"/);
    await renderedFont(page, '.message-code-block pre code', /JetBrains Mono/);
    await expect(reply.locator('pre code')).toHaveCSS('font-variant-ligatures', 'none');
    await page.getByRole('textbox').fill('A composed thought. '.repeat(40));
    const measurement = await page.evaluate(() => {
      const input = getComputedStyle(document.querySelector('.chat-composer textarea')!);
      const mirror = getComputedStyle(document.querySelector('.composer-input-measure')!);
      return [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'fontStyle',
        'lineHeight',
        'letterSpacing',
        'fontOpticalSizing',
      ].every(
        (property) =>
          input[property as keyof CSSStyleDeclaration] ===
          mirror[property as keyof CSSStyleDeclaration],
      );
    });
    expect(measurement).toBe(true);
    await page.getByRole('combobox', { name: /AI model/ }).click();
    await expect(page.locator('.model-selector-name').first()).toHaveCSS(
      'font-family',
      /^"Anthropic Sans Text"/,
    );
    await expect(page.locator('.model-selector-description').first()).toHaveCSS(
      'font-family',
      /^"Anthropic Sans Text"/,
    );
    await renderedFont(page, '.model-selector-name', /Anthropic Sans Text/);
    await page.keyboard.press('Escape');
    if (testInfo.project.name === 'mobile')
      await page.getByRole('button', { name: 'Open chat history' }).click();
    await expect(page.locator('.history-link')).toHaveCSS('font-family', /^"Anthropic Sans Text"/);
    await expect(page.locator('.history-group-label')).toHaveCSS(
      'font-family',
      /^"Anthropic Sans Text"/,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath(`typography-${colorScheme}-chat.png`) });
  });
}

test('blocked webfonts fall back cleanly and keep narrow navigation and the composer usable', async ({
  page,
}) => {
  await page.route(/\.(?:woff2|otf)(?:\?.*)?$/, (route) => route.abort());
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const route of ['/', '/appearance', '/about', '/account', '/chat']) {
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Switch to (dark|light) mode/ }),
    ).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  const input = page.getByRole('textbox', { name: 'Message PriyoGPT' });
  await input.fill('Readable fallback text — বাংলা हिन्दी 日本語.');
  await expect(input).toHaveValue('Readable fallback text — বাংলা हिन्दी 日本語.');
  await expect(input).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
});
