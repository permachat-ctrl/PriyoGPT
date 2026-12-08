# PriyoGPT

A premium AI conversation interface for **PriyoGPT**, created for **Priyojit Sarkar**. Built from an empty workspace with React, TypeScript, and Vite, then extended with a chat workspace while preserving the approved homepage design. No website templates.

## Scope

The site includes the approved homepage, a responsive chat workspace, Appearance, About, Account, and not-found pages. Accounts, chat requests and credit accounting use the application backend.

**AI requests are enabled.** Signed-in users can send messages, select PriyoGPT, Pro or Max, stop streaming and retry errors. The backend automatically detects OpenAI, Anthropic, Google Gemini, OpenRouter or Groq from your server API key (with built-in model limits, streaming protocols and verified rate cards) and also supports any custom OpenAI-compatible gateway via `.env`.

Open **http://127.0.0.1:5173/chat** to try the workspace.

## Run locally

Requires Node.js 24 (tested on 24.16.0).

```sh
npm ci
npm run dev # Starts both the API server (port 3001) and frontend (port 5173)
```

Open **http://127.0.0.1:5173**. The server binds to the local machine only.

To run them separately, use `npm run dev:api` and `npm run dev:web` in two terminals. Open `/account` for username/password registration, sign-in, password changes and server-backed usage details. See [backend setup](docs/backend.md) for `.env`, database persistence, administration and deployment requirements.

```sh
npm run lint     # ESLint, including React hooks and refresh rules
npm run build    # Strict TypeScript checks and production bundle
npm run preview  # Serve the production build on port 4173
npm test         # Chat controller, backend and desktop/mobile browser checks
npm run check    # Lint, build, and browser checks in sequence
npm run format   # Format the project with Prettier
```

Browser tests use installed Google Chrome on Windows. Elsewhere they use Playwright Chromium; run `npx playwright install chromium` once. To select another installed browser, set `PLAYWRIGHT_CHANNEL` (for example `msedge`). Tests automatically start the production preview server, so run `npm run build` before `npm test`.

`node scripts/capture.mjs` saves desktop and mobile captures in `.cache/screenshots/` while the development server is running. View test results with `npx playwright show-report`.

## Implemented interactions

- Separate chat workspace at `/chat`, with saved conversations at `/chat/:id`.
- Expanding glass composer, Enter to submit, Shift+Enter for a newline, and IME-safe input.
- Empty-message prevention, multiline text, safe plain-text rendering, and focus retention after sending.
- Local chat history, new conversations, direct-refresh recovery, and browser back/forward navigation.
- Responsive history sidebar with conversation search, inline rename, confirmed delete, a focus-contained mobile drawer, Escape handling, and background isolation.
- Starter prompts on the signed-in empty state and a sign-in hint for guests, with an account-status loading gate so restored sessions never split history across browser stores.
- Readable user/assistant layouts and provider-independent connecting, streaming, stopped, and error states.
- Authenticated streaming, model selection, cancellation, retry and server-backed usage updates; errors preserve the message without fabricating responses.
- Client-side page navigation, deep links, browser back/forward, and an unknown-route page.
- Global 1.32-second ash transitions between pages and saved chats, including browser back/forward. Reduced motion uses a 160ms opacity fade. In-page anchors and first-message URL updates remain in place.
- Mobile navigation with expanded state, Escape handling, and focus restoration.
- One permanent Golden design, preserving its light and dark colors.
- A shared circular light/dark toggle in every page header, with persistent preferences and no startup flash.
- Native, keyboard-operable glass transparency and softness sliders with live previews.
- Reduced-motion preference that always respects the operating system setting.
- Browser-local appearance persistence, reset, and cross-tab preference synchronization.
- Graceful fallback when stored preferences are corrupt or browser storage is blocked.
- Hover, pressed, focus, ripple, and subtle floating states.
- Skip navigation, route-change focus management, semantic landmarks, labeled controls, and live status messages.
- Social preview metadata, a web app manifest, robots rules, and a Golden-colored favicon.

Appearance preferences use `localStorage` key `priyogpt.appearance.v1`; guest history uses `priyogpt.conversations.v1` and signed-in history adds `.user.<userId>`. Signing out hides that account's cached conversations. Accepted generation requests and completed responses are also saved in owner-scoped server conversations; frontend history does not yet load across devices. If browser storage is blocked or full, the local cache works only for the current visit. Provider calls run exclusively on the backend. There are no analytics or runtime third-party assets. Fonts and the original vector artwork are served locally.

## Structure

```text
src/
  App.tsx                 Route selection, titles, and navigation focus
  main.tsx                Application entry
  components/
    Layout.tsx            Responsive navigation and footer
    GlassBloom.tsx        Original theme-aware vector sculpture
    ui/                   Reusable buttons, links, logo, slider, and toggle
    chat/                 Composer, sidebar, and conversation rendering
  chat/
    client.ts             Authenticated application API and SSE streaming client
    store.ts              Observable state, generation lifecycle, stop, and retry
    storage.ts            Validated local history persistence
    ChatProvider.tsx      React integration for the chat store
  lib/
    navigation.ts         History API navigation
    preferences.ts        Preference defaults, validation, and persistence
  pages/                  Home, Chat, Appearance, About, Account, and not-found
  state/                  Shared appearance context and provider
  styles/                 Fonts, theme tokens, global styles, components, pages
server/                   Authentication, provider transport, generation and accounting
shared/sse.ts             Bounded streaming event parser
tests/                    End-to-end and automated accessibility checks
tests/backend/            Isolated API, provider and accounting tests
tests/unit/               Chat lifecycle tests with isolated test-only adapters
scripts/capture.mjs       Desktop and mobile screenshot capture
docs/design-system.md     Visual system and extension guidelines
docs/navigation.md        Global transitions, routing and cleanup behavior
docs/ai-integration.md    Backend adapter contract and integration boundaries
```

## Production hosting

`npm run build` writes the frontend to `dist/`. Serve only that directory over HTTPS with an SPA fallback for page routes including `/account` and `/chat/:id`; forward `/api/*` to the backend on the same origin. Never publish the workspace root, `.env`, or database. Run `npm run start:api` with an explicit HTTPS `PUBLIC_ORIGIN` and a private persistent database volume. See [the deployment contract](docs/backend.md#deployment-contract). Hosting remains undecided.

## Validation

The Playwright suite covers chat input and IME behavior, authenticated streaming and gateway errors, retries, model selection, usage updates, account cache isolation, history recovery, sidebar focus, safe message rendering, scroll behavior, page navigation, preference persistence/reset, motion settings, storage failure, 320–1920px overflow checks, and automated WCAG 2.2 AA checks. Palette contrast is checked with maximum transparency and minimum blur. Node tests verify the chat controller (including rename, delete, and request cancellation on delete), provider adapters, authentication, credit accounting and generation lifecycle. Tests use isolated databases and synthetic gateways/rates; they do not load the real key or contact external gateways. Automated accessibility checks complement visual and keyboard review.

See [the design system](docs/design-system.md) before changing the interface and [AI integration notes](docs/ai-integration.md) before connecting a model backend.
