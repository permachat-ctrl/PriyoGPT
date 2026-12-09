import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { messageFixture, markdownSample, codeSample } from './support/message-fixture';

async function seed(
  page: Page,
  fixture = messageFixture,
  storageKey = 'priyogpt.conversations.v1',
) {
  await page.addInitScript(
    ({ conversation, key }) => {
      localStorage.setItem(key, JSON.stringify([conversation]));
    },
    { conversation: fixture, key: storageKey },
  );
  await page.goto('/chat/' + fixture.id);
  await page.evaluate(() => document.fonts.ready);
}

async function readClipboard(page: Page) {
  // Windows converts clipboard line endings to CRLF. Compare the text with
  // normalized newlines without changing the application's copy behavior.
  return page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'));
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`${colorScheme}: user bubbles and Markdown replies remain readable and accessible`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await seed(page);
    const reply = page.getByRole('article', { name: 'PriyoGPT response', exact: true }).first();
    await expect(
      reply.getByRole('heading', { name: 'Start small, leave room to grow' }),
    ).toBeVisible();
    await expect(reply.locator('ol > li')).toHaveCount(3);
    await expect(reply.locator('ul ul li')).toHaveText('Capture them with a short note.');
    await expect(reply.locator('pre code')).toHaveText(codeSample);
    await expect(reply.locator('table tbody tr')).toHaveCount(2);
    // The fixture uses a tight Markdown list, so inline code is a child of li.
    await expect(reply.locator('li > code')).toHaveText('smallSteps()');
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page
      .locator('.message-scroll-area')
      .evaluate((area) => area.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({
      path: testInfo.outputPath(`messages-${colorScheme}.png`),
      fullPage: true,
    });
    await reply.locator('.message-code-block').scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath(`messages-${colorScheme}-code.png`),
      fullPage: true,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.reload();
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('priyogpt.conversations.v1')!)[0].messages[1].content,
      ),
    ).toBe(markdownSample);
    await expect(page.getByRole('textbox')).toHaveValue('');
  });
}

test('copy message and copy code put the original text on the clipboard', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await seed(page);
  const user = page.getByRole('article', { name: 'Your message', exact: true }).first();
  await user.hover();
  await user.getByRole('button', { name: 'Copy message' }).click();
  await expect(user.getByRole('status')).toHaveText('Copied to clipboard.');
  expect(await readClipboard(page)).toBe(messageFixture.messages[0].content);
  const reply = page.getByRole('article', { name: 'PriyoGPT response', exact: true }).first();
  await reply.getByRole('button', { name: 'Copy code' }).click();
  expect(await readClipboard(page)).toBe(codeSample);
  await reply.hover();
  await reply.getByRole('button', { name: 'Copy message' }).click();
  expect(await readClipboard(page)).toBe(markdownSample);
});

test('clipboard failure is honest and does not change the conversation', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new DOMException('Blocked', 'NotAllowedError');
        },
      },
    });
  });
  await seed(page);
  const user = page.getByRole('article', { name: 'Your message', exact: true }).last();
  await user.hover();
  await user.getByRole('button', { name: 'Copy message' }).click();
  await expect(user.getByRole('status')).toHaveText('Couldn’t copy. Select the text to copy it.');
  await expect(user.locator('.message-body')).toHaveText(messageFixture.messages[2].content);
});

test('long text, wide code, tables and untrusted Markdown stay safe on narrow screens', async ({
  page,
}) => {
  const unsafe =
    '<img src="https://invalid.example/track" onerror="alert(1)">\n\n[unsafe](javascript:alert(1))\n\n![A descriptive image](https://invalid.example/image.png)';
  const code = 'const longValue = "' + 'long_identifier_'.repeat(50) + '";';
  const fixture = {
    ...messageFixture,
    messages: messageFixture.messages.slice(0, 2).map((message) => ({
      ...message,
      content:
        message.role === 'user'
          ? '**Keep my text literal**\n' + 'LongMessage'.repeat(200)
          : markdownSample + '\n\n' + unsafe + '\n\n```text\n' + code + '\n```',
    })),
  };
  const outside: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('invalid.example')) outside.push(request.url());
  });
  await seed(page, fixture);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const user = page.locator('.chat-message--user .message-body');
    await expect(user).toContainText('**Keep my text literal**');
    await expect(user.locator('strong')).toHaveCount(0);
    expect((await user.boundingBox())!.width).toBeLessThanOrEqual(560);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const pre = page.locator('.message-code-block pre').last();
    expect(await pre.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(
      page.locator('.message-body img, .message-body script, .message-body a[href^="javascript:"]'),
    ).toHaveCount(0);
  }
  expect(outside).toEqual([]);
});

test('streaming keeps code nodes stable, follows the bottom and respects scrolling up', async ({
  page,
}) => {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'messages-stream-user',
          username: 'stream_tester',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'stream-test-csrf',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
    }),
  );
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      if (String(args[0]).endsWith('/api/generate')) {
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              (
                window as unknown as { messageStream: ReadableStreamDefaultController<Uint8Array> }
              ).messageStream = controller;
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return original(...args);
    };
  });
  await seed(page, messageFixture, 'priyogpt.conversations.v1.user.messages-stream-user');
  const input = page.getByRole('textbox');
  await input.fill('Show a streamed code example');
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop response' })).toBeEnabled();
  // The stop control appears during connecting, before fetch creates the stream.
  await page.waitForFunction(() =>
    Boolean((window as unknown as { messageStream?: unknown }).messageStream),
  );
  const emit = (text: string) =>
    page.evaluate((delta) => {
      (
        window as unknown as { messageStream: ReadableStreamDefaultController<Uint8Array> }
      ).messageStream.enqueue(
        new TextEncoder().encode(
          'data: ' + JSON.stringify({ type: 'delta', text: delta }) + '\n\n',
        ),
      );
    }, text);
  await emit(
    '## A streamed example\n\nA response that grows at your pace.\n\n```javascript\nconst first = 1;\n',
  );
  const reply = page.getByRole('article', { name: 'PriyoGPT response', exact: true }).last();
  const pre = await reply.locator('pre').elementHandle();
  const area = page.locator('.message-scroll-area');
  await expect
    .poll(() => area.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(4);
  await emit('const second = 2;\n'.repeat(30));
  expect(await pre!.evaluate((el) => el.isConnected)).toBe(true);
  await expect
    .poll(() => area.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(4);
  await area.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.getByRole('button', { name: 'Scroll to latest message' })).toBeVisible();
  await emit('const third = 3;\n');
  expect(await area.evaluate((el) => el.scrollTop)).toBeLessThan(4);
  await page.getByRole('button', { name: 'Scroll to latest message' }).click();
  await emit('```\n\nAll done.');
  await page.evaluate(() => {
    const controller = (
      window as unknown as { messageStream: ReadableStreamDefaultController<Uint8Array> }
    ).messageStream;
    controller.enqueue(new TextEncoder().encode('data: {"type":"done"}\n\n'));
    controller.close();
  });
  await expect(page.getByRole('button', { name: 'Stop response' })).toHaveCount(0);
  await expect(reply.locator('.message-actions')).not.toHaveAttribute('data-streaming', 'true');
  await expect(reply.getByRole('button', { name: 'Copy message' })).toBeEnabled();
  expect(await pre!.evaluate((el) => el.isConnected)).toBe(true);
});

test('device and saved reduced-motion preferences disable message movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await expect(page.locator('.chat-message').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.message-scroll-area')).toHaveCSS('scroll-behavior', 'auto');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() =>
    localStorage.setItem('priyogpt.appearance.v1', JSON.stringify({ reducedMotion: true })),
  );
  await page.reload();
  await expect(page.locator('.chat-message').first()).toHaveCSS('animation-name', 'none');
});
