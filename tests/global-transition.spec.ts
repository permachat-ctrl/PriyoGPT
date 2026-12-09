import { test, expect, type Page } from '@playwright/test';

const routes = [
  '/',
  '/chat',
  '/appearance',
  '/about',
  '/account',
  '/chat/transition-fixture',
  '/future-page',
];
const layers = '.ash-transition, .ash-particles, .ash-filter-definitions, #ash-frozen-page';

async function setup(page: Page) {
  const start = new Date();
  await page.clock.install({ time: start });
  await page.addInitScript(() => {
    const date = new Date().toISOString();
    const seeded = JSON.stringify([
      {
        id: 'transition-fixture',
        title: 'Preserved conversation',
        createdAt: date,
        updatedAt: date,
        messages: [
          {
            id: 'transition-message',
            role: 'user',
            content: 'Keep this message across pages.',
            createdAt: date,
            delivery: 'local',
          },
        ],
      },
    ]);
    localStorage.setItem('priyogpt.conversations.v1', seeded);
    localStorage.setItem('priyogpt.conversations.v1.user.transition-user', seeded);
  });
}

async function openPage(page: Page, route: string) {
  await page.goto(route);
  // A new document starts its timers normally; pause after each full load, before navigation.
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
  await page.clock.runFor(32);
}

// Plain anchors also exercise the document-level fallback used by future route components.
async function linkTo(page: Page, href: string) {
  await page.evaluate((href) => {
    const link = document.createElement('a');
    link.href = href;
    document.getElementById('root')!.append(link);
    link.click();
    link.remove();
  }, href);
}

async function revealing(page: Page, effect: 'ash' | 'fade' = 'ash') {
  await expect
    .poll(async () => {
      await page.clock.runFor(32);
      return page.locator('.ash-transition').getAttribute('data-phase');
    })
    .toBe(effect === 'ash' ? 'dissolving' : 'fading');
  await expect(page.locator('.ash-transition')).toHaveCount(1);
  await expect(page.locator('.ash-transition')).toHaveAttribute('data-effect', effect);
  await expect(page.locator('#root')).toHaveAttribute('inert', '');
  await expect(page.locator('#root #main-content')).toHaveCount(1);
  await expect(page.locator('#ash-frozen-page')).toHaveCount(1);
  if (effect === 'ash') {
    expect(
      Number(await page.locator('.ash-transition').getAttribute('data-particle-count')),
    ).toBeGreaterThanOrEqual(2000);
    await expect(page.locator('.ash-particles')).toHaveCount(1);
  } else {
    await expect(page.locator('.ash-particles, .ash-filter-definitions')).toHaveCount(0);
  }
}

async function finished(page: Page) {
  await page.clock.runFor(1500);
  await expect(page.locator(layers)).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.locator('#root')).not.toHaveAttribute('aria-busy');
}

for (const source of routes) {
  test('global route coverage from ' + source, async ({ page }, testInfo) => {
    test.setTimeout(90000);
    await setup(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Every ordered route pair is checked on desktop and mobile, including an unknown future path.
    for (const destination of routes.filter((route) => route !== source)) {
      await openPage(page, source);
      await page.evaluate((source) => {
        document.getElementById('root')!.dataset.sourceRoute = source;
      }, source);
      const before = await page.evaluate(() => history.length);
      await linkTo(page, destination);
      await revealing(page);
      await expect(page).toHaveURL(destination);
      await expect(page.locator('#ash-frozen-page')).toHaveAttribute('data-source-route', source);
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
      if (source === '/appearance' && destination === '/account') {
        await page.clock.runFor(350);
        await page.screenshot({ path: testInfo.outputPath('appearance-to-account-ashes.png') });
      }
      await finished(page);
      await expect(page.locator('#main-content')).toBeFocused();
      if (destination === '/chat/transition-fixture')
        await expect(page.locator('.message-body')).toHaveText('Keep this message across pages.');
    }
    expect(errors).toEqual([]);
  });
}

test('back and forward interrupt cleanly without overlapping layers or duplicating history', async ({
  page,
}) => {
  await setup(page);
  await openPage(page, '/appearance');
  const before = await page.evaluate(() => history.length);
  await linkTo(page, '/account');
  await revealing(page);
  await linkTo(page, '/about');
  await expect(page).toHaveURL('/account');
  await expect(page.locator('.ash-transition')).toHaveCount(1);
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await page.goBack();
  await revealing(page);
  await expect(page).toHaveURL('/appearance');
  await page.goForward();
  await revealing(page);
  await expect(page).toHaveURL('/account');
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await finished(page);
  await page.goBack();
  await revealing(page);
  await finished(page);
  await expect(page.getByRole('slider', { name: 'Transparency' })).toBeEnabled();
});

test('reduced motion uses a brief opacity fade for both device and saved preferences', async ({
  page,
}) => {
  await setup(page);
  for (const preference of ['device', 'saved']) {
    await page.emulateMedia({
      reducedMotion: preference === 'device' ? 'reduce' : 'no-preference',
    });
    await openPage(page, '/appearance');
    if (preference === 'saved') await page.getByRole('switch', { name: 'Less motion' }).click();
    await linkTo(page, '/account');
    await revealing(page, 'fade');
    await page.clock.runFor(48);
    const opacity = await page
      .locator('.ash-frozen-frame')
      .evaluate((node) => Number(getComputedStyle(node).opacity));
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    await page.clock.runFor(160);
    await expect(page.locator(layers)).toHaveCount(0);
    await expect(page.locator('#main-content')).toBeFocused();
    await page.goBack();
    await revealing(page, 'fade');
    await finished(page);
  }
});

test('in-page anchors and message URL updates stay in place; saved chats and New chat transition', async ({
  page,
}, testInfo) => {
  await setup(page);
  await openPage(page, '/');
  await linkTo(page, '/#experience');
  await page.clock.runFor(32);
  await expect(page.locator(layers)).toHaveCount(0);
  await expect(page).toHaveURL('/#experience');
  await linkTo(page, '/');
  await expect(page.locator(layers)).toHaveCount(0);
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'transition-user',
          username: 'transition_tester',
          role: 'user',
          createdAt: new Date().toISOString(),
        },
        csrfToken: 'transition-test-csrf',
      },
    }),
  );
  await page.route('**/api/usage', (route) =>
    route.fulfill({
      json: { percentage: 100, remaining: '1000', allocated: '1000', lowUsage: false },
    }),
  );
  await page.route('**/api/generate', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Gateway unavailable.' } }),
    }),
  );
  await openPage(page, '/chat');
  await page.getByRole('textbox').fill('A message must not be interrupted.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator(layers)).toHaveCount(0);
  const chatUrl = page.url();
  await expect(page.getByRole('alert')).toContainText('Gateway unavailable.');
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await page.getByRole('link', { name: 'Preserved conversation', exact: true }).click();
  await revealing(page);
  await finished(page);
  await expect(page.locator('.message-body')).toHaveText('Keep this message across pages.');
  await page.goBack();
  await revealing(page);
  await finished(page);
  await expect(page).toHaveURL(chatUrl);
  await expect(page.locator('.message-body')).toHaveText('A message must not be interrupted.');
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open chat history' }).click();
  await page
    .locator('.chat-sidebar')
    .getByRole('button', { name: 'New chat', exact: true })
    .click();
  await revealing(page);
  await finished(page);
  await expect(page.getByRole('textbox')).toBeFocused();
});

test('query routes are rendered correctly and share the controller', async ({ page }) => {
  await setup(page);
  await openPage(page, '/about');
  await linkTo(page, '/about?view=details');
  await revealing(page);
  await finished(page);
  await expect(page).toHaveURL('/about?view=details');
  await expect(page.locator('.about-page')).toHaveCount(1);
  await page.goBack();
  await revealing(page);
  await finished(page);
  await expect(page).toHaveURL('/about');
});

test('repeated navigation releases animation frames, observers and temporary listeners', async ({
  page,
}) => {
  await setup(page);
  await openPage(page, '/appearance');
  await page.evaluate(() => {
    const observers = new Set<MutationObserver>();
    const Observer = window.MutationObserver;
    window.MutationObserver = class extends Observer {
      observe(...args: Parameters<MutationObserver['observe']>) {
        observers.add(this);
        super.observe(...args);
      }
      disconnect() {
        observers.delete(this);
        super.disconnect();
      }
    };
    const frames = new Set<number>();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      const id = request((time) => {
        frames.delete(id);
        callback(time);
      });
      frames.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      frames.delete(id);
      cancel(id);
    };
    const handlers = new Set<EventListenerOrEventListenerObject>();
    const add = document.addEventListener.bind(document);
    const remove = document.removeEventListener.bind(document);
    document.addEventListener = (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (listener && ['wheel', 'touchmove', 'keydown', 'visibilitychange'].includes(type))
        handlers.add(listener);
      if (listener) add(type, listener, options);
    };
    document.removeEventListener = (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ) => {
      if (listener) handlers.delete(listener);
      if (listener) remove(type, listener, options);
    };
    Object.defineProperty(window, '__transitionResources', {
      get: () => ({ observers: observers.size, frames: frames.size, handlers: handlers.size }),
    });
  });
  for (let iteration = 0; iteration < 3; iteration++) {
    await linkTo(page, '/account');
    await revealing(page);
    // Interrupt some transitions before the frame/readiness work has completed.
    if (iteration === 1) await page.goBack();
    else {
      await finished(page);
      await linkTo(page, '/appearance');
    }
    await revealing(page);
    await finished(page);
  }
  expect(await page.evaluate(() => Reflect.get(window, '__transitionResources'))).toEqual({
    observers: 0,
    frames: 0,
    handlers: 0,
  });
});

test('a throwing Canvas fails open and leaves future navigation functional', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => {
      throw new Error('Test-only Canvas failure');
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/appearance');
  await linkTo(page, '/account');
  await expect(page).toHaveURL('/account');
  await expect(page.locator(layers)).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await linkTo(page, '/chat');
  await expect(page).toHaveURL('/chat');
  await page.getByRole('textbox').fill('Navigation recovered.');
  expect(errors).toEqual([]);
});

test('a failure during particle drawing immediately unlocks the destination', async ({ page }) => {
  await setup(page);
  await openPage(page, '/appearance');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await linkTo(page, '/account');
  await revealing(page);
  await page.evaluate(() => {
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.classList.contains('ash-particles')) {
        CanvasRenderingContext2D.prototype.clearRect = clear;
        throw new Error('Test-only rendering failure');
      }
      clear.apply(this, args);
    };
  });
  await page.clock.runFor(32);
  await expect(page.locator(layers)).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await expect(page.locator('#main-content')).toBeFocused();
  await page.getByLabel('Username', { exact: true }).fill('Still usable');
  await expect(page.getByLabel('Username', { exact: true })).toHaveValue('Still usable');
  await linkTo(page, '/appearance');
  await revealing(page);
  await finished(page);
  expect(errors).toEqual([]);
});
