# AI integration

## Enabled request path

`src/chat/client.ts` posts to the same-origin `/api/generate` endpoint with the session CSRF token. The local server configuration sets `AI_GENERATION_ENABLED=true`. Missing API keys, setup errors, authentication failures and gateway errors are shown in the error panel with retry.

## Supported providers and automatic setup

The server loads credentials only from its environment (`AI_API_KEY`, or `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`). Never use a `VITE_*` credential or place keys in browser requests, logs or public assets.

When `AI_PROVIDER` is omitted, the server infers the provider from the key env variable name or API key prefix:

| Provider | Key prefix / env var | Base URL | Default protocol | Default models (`standard` / `pro` / `max`) |
| --- | --- | --- | --- | --- |
| `openai` | `sk-...` / `OPENAI_API_KEY` | `https://api.openai.com/v1` | `chat` | `gpt-4o-mini`, `gpt-4.1-mini`, `gpt-4.1` |
| `anthropic` | `sk-ant-...` / `ANTHROPIC_API_KEY` | `https://api.anthropic.com/v1` | `claude_native` | `claude-haiku-4-5`, `claude-sonnet-4-5`, `claude-opus-4-5` |
| `gemini` | `AIza...` / `GEMINI_API_KEY` | `https://generativelanguage.googleapis.com/v1beta` | `gemini_native` | `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-4-carbon` |
| `openrouter` | `sk-or-v1-...` / `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` | `chat` | `openai/gpt-4o-mini`, `anthropic/claude-sonnet-4.5`, `openai/gpt-4.1` |
| `groq` | `gsk_...` / `GROQ_API_KEY` | `https://api.groq.com/openai/v1` | `chat` | `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `openai/gpt-oss-120b` |

Built-in presets include verified published USD rate cards, `AI_CREDITS_PER_USD=100` and safe request-level token limits (`contextTokens: 32768`, `outputTokens: 4096`). Any model ID, protocol (`chat`, `responses`, `claude_native`, `gemini_native`), token limit or rate can be overridden per tier (`STANDARD`, `PRO`, `MAX`) in `.env`. Custom `AI_PROVIDER=openai_compatible` gateways require explicit limits and rate variables before dispatch.

## Request and accounting lifecycle

The browser sends a request ID, conversation ID, public model identity and latest user message ID/content. It does not supply trusted assistant history, costs or usage. The server verifies ownership, deduplicates the latest message, builds context from persisted messages and atomically reserves credits/USD with a generation job.

Without a provider-specific tokenizer, the reservation conservatively covers the configured per-request context plus maximum output, using the greater input/cache rate; insufficient available credits or cap headroom rejects the request before dispatch. Actual usage reconciles the reservation and completed assistant text is persisted before the final event.

Completed request IDs replay their stored result without another provider call. A new retry uses a new request ID and the same message ID. Running or unresolved jobs block concurrent generation and conversation mutation. Confirmed rejection before generation releases the hold; cancellation, unknown transport errors, missing usage and crashes retain it for operator reconciliation. An over-reservation billing discrepancy commits a persistent spending halt.

The HTTP response is SSE with `delta`, `usage`, `done` or safe `error` events. Errors before streaming starts are JSON HTTP errors. Stop aborts the browser fetch and provider work; late events are ignored and partial text remains marked incomplete.

## Frontend state and persistence

`ChatStore` owns connecting, streaming, complete, error and stopped states. The selected public model persists per conversation, and assistant responses retain their model identity. The composer supports Enter, Shift+Enter, IME input and a 20,000-character interface limit.

Account changes remount the store and cancel old requests. Guest and signed-in browser caches are separate. Accepted requests and completed responses are saved on the server, while frontend history currently restores from the account's cache in the same browser.
