# Backend and account foundation

The API uses Fastify and Node 24's built-in SQLite driver. Authentication, conversations, provider contracts, token accounting and credit management live in separate `server/` modules. No hosting provider has been selected.

## Current scope

- Real username/password accounts at `/account`, with no email or phone requirement.
- Server sessions, password changes, sign-out and sign-out everywhere.
- Real server-backed usage details and a sidebar usage indicator for signed-in users.
- Persistent, owner-isolated conversation/message APIs. Chat requests use server-stored context; frontend history restores from a separate browser cache for each account.
- Atomic credit reservation, reconciliation, manual allocations and spending safeguards, tested without provider calls.
- **AI requests are enabled with `AI_GENERATION_ENABLED=true`.** `/api/generate` performs authenticated streaming through the unified AI gateway (`server/providers/gateway.ts`), reserves and reconciles usage, and reports specific configuration or gateway errors. Supported providers (`openai`, `anthropic`, `gemini`, `openrouter`, `groq`) ship with built-in model defaults, protocols, token limits and verified rate cards, while custom `openai_compatible` gateways require explicit configuration.

## Local development

Use Node **24.16 or newer in the Node 24 line**. Run commands from `D:\Priyogpt-Web`:

```sh
npm ci
npm run dev:api
```

In another terminal:

```sh
npm run dev
```

Open <http://127.0.0.1:5173/account>. The frontend proxies `/api` to port 3001. Use `127.0.0.1`, not `localhost`, because mutation origins must match `PUBLIC_ORIGIN` exactly. For manual production-preview testing on port 4173, start the API with `PUBLIC_ORIGIN=http://127.0.0.1:4173` instead.

The API loads `.env` using Node's environment-file support. `AI_API_KEY` belongs only in that file or the backend's deployment secret environment. Never add a `VITE_` prefix. `.env`, database files and local data directories are ignored. `.env.example` contains only blank credential fields and public configuration examples; do not copy it over an existing `.env`.

The local SQLite database is created at `.data/priyogpt.sqlite`, with versioned migrations, foreign keys, WAL and a busy timeout. It persists across restarts. Test databases never use this file or read `.env`.

## Authentication and request boundaries

- Usernames: 3–32 ASCII letters, numbers or underscores; uniqueness is case-insensitive. Display spelling is retained.
- Passwords: 8–128 Unicode characters, at most 512 UTF-8 bytes. Async scrypt uses N=131072, r=8, p=1, a random 32-byte salt and a 64-byte output. At most two password derivations run simultaneously per process; size deployment memory for these allocations (roughly 128 MiB each) plus runtime overhead.
- Opaque 256-bit session tokens are stored only as SHA-256 hashes. Cookies are HttpOnly, SameSite=Strict, Path=/; production adds Secure and the `__Host-` prefix. No browser storage holds passwords or session tokens.
- Seven-day absolute expiry and 24-hour idle expiry, with at most ten concurrent sessions. Login rotates the current browser session. Password changes revoke other sessions. Expired or revoked sessions cannot mutate data.
- Mutations require JSON and an exact same-origin `Origin` header. Authenticated mutations also require the session-bound `X-CSRF-Token` returned by the session endpoint. No wildcard CORS or forwarded-IP trust is enabled.
- Default request limit: 120/minute/IP (`API_REQUESTS_PER_MINUTE`). Registration: 5/hour/IP. Login: 10/15 minutes/IP and username. Password changes: 5/15 minutes/user. Generation: 12/minute/user. Rate counters persist in SQLite.
- Unknown request fields are rejected; clients cannot choose roles, wallets, assistant message roles, provider quotes or billable usage. Error responses contain safe public messages. Request bodies, credentials and provider data are not logged.

## Confirmed temporary credit policy

| Setting                                | Default                             |
| -------------------------------------- | ----------------------------------- |
| Initial allocation                     | 1,000 credits, once per new account |
| Daily user limit                       | 200 credits                         |
| Monthly user limit                     | 1,000 credits                       |
| Global monthly provider spending limit | $10 USD                             |
| Multipliers                            | PriyoGPT 1×, Pro 3×, Max 6×         |
| Refill                                 | Manual admin allocations only       |

See `.env.example` for per-model daily/monthly overrides. Multipliers are centralized in `server/models/catalog.ts`. Calendar periods use **UTC**. Usage is booked in the period in which it is settled; unresolved holds count in every current period until reconciled. Daily/monthly counters resetting never replenish a wallet. The percentage is available credits divided by all allocated credits, including later manual allocations, clamped to 0–100.

All amounts use integer millionths and BigInt intermediate arithmetic. Cached input is a subset of total input, which includes conversation context. Input and output rates are separate; model multipliers affect credits, never the provider's actual USD cost. A verified provider rate card and an explicitly configured credits-per-dollar conversion are required. Tests use visibly synthetic fixture rates only.

Reservation checks, wallet updates and generation job creation share one `BEGIN IMMEDIATE` transaction, including the global cap. Nested transactions use savepoints. Pending requests retain their holds through crashes and month boundaries. Only confirmed unbilled requests get a full refund; actual usage releases the unused portion of the hold. Completed generation request IDs replay stored results without another provider call; running or pending jobs prevent concurrent retries and conversation mutations.

If actual reported usage exceeds a reservation, the server retains the hold, records the reported discrepancy, audits it, and commits a persistent **global spending halt** before raising an error. No automatic refund or restart clears that halt. Operator reconciliation and a provider-specific recovery procedure must be added before enabling generation. The cap controls reservations made by this application; provider-side spending limits must also be verified before live use, particularly if a key is shared with other applications.

## Manual administration

No default admin or password is created. Create the intended account normally, then an authorized operator can promote it on the backend host:

```sh
npm run admin:promote -- existing_username
```

An admin can submit `POST /api/admin/allocations` using their normal authenticated cookie, exact Origin and session CSRF token:

```json
{
  "userId": "recipient-account-id",
  "credits": "1000",
  "reason": "Approved testing allocation",
  "idempotencyKey": "a-unique-allocation-reference"
}
```

The user ID is returned on signup and by that user's session endpoint. Use a fresh 16–80 character alphanumeric/hyphen reference per allocation; reuse the same reference when retrying the same allocation. Duplicate matching requests never allocate twice; conflicting requests fail. Admin roles are checked against the database for each request. Promotions, allocations, password changes and conversation deletions are audited. The app has no password recovery mechanism yet, and no automatic refills.

## API overview

| Endpoint                                  | Behavior                                                           |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `GET /api/health`                         | Liveness, no private data                                          |
| `GET /api/models`                         | Public names/multipliers and generation availability               |
| `GET /api/auth/session`                   | Session identity and CSRF token, or guest                          |
| `POST /api/auth/register`, `/login`       | Username/password authentication                                   |
| `POST /api/auth/logout`, `/logout-all`    | Session revocation                                                 |
| `POST /api/auth/password`                 | Verify current password, set new password, revoke sessions         |
| `GET /api/usage`, `/usage/history`        | Current user's balance and latest 100 request records              |
| `POST /api/admin/allocations`             | Audited manual admin allocation                                    |
| `GET/POST /api/conversations`             | List latest 100 / create owned conversations                       |
| `GET/PATCH/DELETE /api/conversations/:id` | Load / rename or change selected model / delete                    |
| `POST /api/conversations/:id/messages`    | Append a user message with transaction-assigned order              |
| `POST /api/generate`                      | Authenticated streaming with server-enforced usage and safe errors |

Credit reservation and settlement have no public mutation endpoints. Conversation APIs enforce ownership on every operation. Frontend local history is separate and is never silently uploaded on sign-in.

## Deployment contract

Build the frontend with `npm run build`; run the server with `npm start` (or `npm run start:api`). In production (`NODE_ENV=production`), the server automatically serves `dist/` (with SPA fallback for page routes and immutable caching for `/assets/*`) while keeping missing `/api/*` paths returning JSON `404`. If an external reverse proxy serves `dist/` directly, set `SERVE_STATIC=false`. Never serve the workspace root, `.env`, `server/` or `.data/` publicly.

Set `NODE_ENV=production`, an explicit HTTPS `PUBLIC_ORIGIN`, `HOST=0.0.0.0` (when containerized or behind a remote proxy), `PORT`, `TRUST_PROXY=1` (or your proxy CIDR list when behind Nginx/Caddy/Cloudflare/PaaS so per-IP rate limiting uses the real client IP), and `DATABASE_PATH` pointing to a private durable local volume. Use a non-root service account, restrictive filesystem permissions/Windows ACLs for secrets and the database, and a supervisor (or the provided `Dockerfile`) that restarts failed processes. Keep the database and WAL together; use SQLite-aware backups or stop writers for a consistent backup, and test restores. Graceful termination closes the database.

This foundation supports a **single-host persistent-volume deployment** (local SQLite via `DATABASE_PATH`), or **Turso/libSQL** over HTTPS via `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` when running on hosts with ephemeral filesystems (such as Render free-tier instances). Horizontal SQLite deployments sharing an NFS file are not supported.

## AI request configuration

The unified provider adapter in `server/providers/gateway.ts` supports four protocols (`chat`, `responses`, `claude_native`, `gemini_native`) and auto-detects `openai`, `anthropic`, `gemini`, `openrouter` and `groq` from standard API keys or provider-specific environment variables (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `AI_API_KEY`).

It refuses credential-bearing redirects, preserves exact model IDs (allowing only dated/numeric snapshot versions), enforces configured output/context bounds and request timeouts, requires terminal usage metadata, and fails closed on incomplete streams or unsupported native cache-creation billing. Built-in presets in `server/providers/presets.ts` supply verified USD rate cards and `32768`/`4096` token ceilings by default; any field can be overridden in `.env`. See [AI integration](ai-integration.md) for environment names and the request lifecycle.

The chat controller now supports model selection, streaming, stop, retry, account-scoped browser caching and usage refresh. Accepted user messages and completed responses are persisted server-side; cross-device frontend history loading, Markdown rendering and provider-specific recovery of unresolved billing remain future work. Responses are safely rendered as plain text.

## Verification

`npm run test:backend` tests accounts, password hashing, session rotation/revocation/expiry, secure cookies, throttling, CSRF, ownership, generation configuration errors, HTTP/SSE streaming, idempotency, exact synthetic token calculations, every credit cap, manual allocations, refunds, pending holds, multiple database connections, restarts and persistent emergency halts. `npm test` additionally runs chat-controller tests and desktop/mobile Playwright checks, including real account HTTP flows, synthetic gateway streaming/errors, cross-tab session restoration, light/dark accessibility and existing navigation/ash transitions. Browser tests start an isolated in-memory API on port 3002 and preview on 4173; they never load `.env` or call external AI providers. Its general request bucket is widened for the browser suite; backend tests retain production defaults and explicitly verify throttling.
