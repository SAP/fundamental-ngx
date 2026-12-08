# Fundamental NGX documentation assistant

The assistant answers Fundamental NGX questions using the generated MCP component catalog.

The docs UI always calls the same-origin `/api/chat` endpoint. Two interchangeable backends serve it, and both run the
same code from [`libs/assistant-core`](../../libs/assistant-core):

| Backend   | Where                                      | What it is                                                                 |
| --------- | ------------------------------------------ | -------------------------------------------------------------------------- |
| `netlify` | [`apps/docs-functions`](../docs-functions) | Netlify Functions `/api/chat` and `/api/mcp` (used by the deployed site)   |
| `nest`    | `apps/chatbot` (this app)                  | A standalone NestJS server exposing `/api/chat`, `/api/mcp`, `/api/health` |

```
yarn start ── ASSISTANT_BACKEND ──┬─ netlify → netlify dev :8888 → apps/docs-functions ─┐
                                  └─ nest    → nx serve docs :4200 ──/api proxy──▶ Nest :3333 ─┤
                                                                                     libs/assistant-core
                                                                                     libs/mcp-server
```

## Run the embedded docs assistant

Run these commands from the repository root.

### 1. Install and generate the MCP catalog

Use Node and Yarn versions compatible with the root `package.json`, then run:

```bash
yarn install --immutable
yarn nx run mcp-server:extract-metadata
```

The second command creates `libs/mcp-server/src/data/components.json`, which the MCP handler needs. `yarn start` also
generates it automatically when it is missing.

### 2. Configure `.env.local`

Create the ignored local environment file:

```bash
cp apps/chatbot/.env.local.example apps/chatbot/.env.local
```

Choose the local backend:

```dotenv
# netlify (default) or nest
ASSISTANT_BACKEND=netlify
```

Optionally configure one server-side provider, or enter a Gemini or Groq key in the assistant UI instead:

```dotenv
# Gemini
GOOGLE_GENERATIVE_AI_API_KEY=...

# Or Groq
GROQ_API_KEY=...

# Or a local Anthropic-compatible proxy (the SDK posts to ${ANTHROPIC_BASE_URL}/messages)
ANTHROPIC_BASE_URL=http://localhost:6655/anthropic/v1
ANTHROPIC_API_KEY=...
```

Set only the provider you want to use. `CHAT_MODEL` is optional; provider defaults are documented in
[`.env.local.example`](./.env.local.example). Other optional settings: `PORT` (Nest port, default `3333`) and
`MCP_SERVER_URL` (MCP endpoint override for either backend). Restart `yarn start` after changing the file.

> Never commit `.env.local` or paste a key into a URL. The file is git-ignored.

### 3. Start the docs with the assistant

From the repository root:

```bash
yarn start
```

`yarn start` runs [`scripts/start-assistant.js`](../../scripts/start-assistant.js). It ensures the MCP catalog exists,
reads `ASSISTANT_BACKEND` (a shell variable such as `ASSISTANT_BACKEND=nest yarn start` wins over `.env.local`) and
starts one of the two stacks. Ctrl-C stops everything it started.

#### `ASSISTANT_BACKEND=netlify` (default)

Runs Netlify Dev, which serves the Angular docs and the `/api/*` Netlify Functions together:

```bash
NPM_CONFIG_USERCONFIG="$PWD/.npmrc" netlify dev \
  --filter docs \
  --command "yarn nx serve docs --excludeTaskDependencies --port=4200" \
  --target-port 4200
```

Wait for `Server now ready on http://localhost:8888` (the first Angular build takes ~30s), then open
**`http://localhost:8888`**. Do not use port `4200` in this mode: it is the Angular server only.

`yarn start:netlify` still runs this mode directly.

#### `ASSISTANT_BACKEND=nest`

Runs two processes:

- `nx serve chatbot` — the NestJS server on `http://localhost:3333` (rebuilds on change)
- `nx serve docs --proxy-config=apps/docs/proxy.assistant.json` — Angular on port `4200`, proxying `/api/*` to Nest

Open **`http://localhost:4200`** once the Angular build finishes. If either process exits, the other is stopped too.

#### Using the assistant

Open the assistant from the floating button:

- If `.env.local` contains a valid provider, the UI reports that the local provider is active and no browser key is required.
- Without a local provider, select Gemini or Groq and enter that provider's key for the current page session.
- Groq uses the internally configured `qwen/qwen3.8-27b` model; the model ID is not supplied by the browser.

## Run the Nest server on its own

```bash
yarn nx serve chatbot                      # development, watch mode, http://localhost:3333
curl http://localhost:3333/api/health      # → {"status":"ok"}
```

## Production build of the Nest server

```bash
yarn nx build chatbot
```

The output in `dist/apps/chatbot` is deployable as a plain Node app (Node ≥ 22.12):

- `main.js` — the server bundle, including `libs/assistant-core`, `libs/mcp-server` and the component catalog
- `package.json` — the runtime npm dependencies to install next to it (`npm install --omit=dev`)

Run it with `NODE_ENV=production PORT=8080 node main.js`. In production the server ignores `apps/chatbot/.env.local`
and never uses server-side provider keys: clients send a Gemini or Groq key in the request headers, exactly like the
deployed Netlify site. Rate limits match Netlify: 10 requests/minute per IP for `/api/chat`, 60 for `/api/mcp`.
`GET /api/health` is available for load-balancer checks.

## Run the docs without the assistant backend

```bash
yarn start:docs
```

This serves the Angular docs directly. The assistant UI may be visible, but `/api/chat` and `/api/mcp` are unavailable
because no backend is running.

## Provider behavior

| Where it runs                              | Supported credential mode                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Netlify Dev or Nest dev on localhost       | Local `.env.local` provider (Gemini, Groq, or Anthropic-compatible), or a Gemini/Groq key entered in the UI |
| Deployed Netlify site / Nest in production | Gemini or Groq key entered in the UI                                                                        |

Local providers are trusted only for local development: under Netlify Dev (`NETLIFY_DEV=true`) for a request addressed
to localhost, or under Nest outside `NODE_ENV=production` for a request from a loopback socket addressed to localhost.

The browser key is kept only in page memory and sent to the same-origin `/api/chat` endpoint. It is not placed in the
URL or local storage.

Provider selection for local environment variables uses this priority: Gemini, Groq, then Anthropic-compatible. If
multiple providers are configured, the first one wins.

## Attachments

Each question can include up to three PNG, JPEG, WebP, GIF, or PDF files. A non-empty text question is still required.
The combined decoded file limit is 256 KiB on deployed sites and 5 MiB only for trusted local development. The UI shows
the active limit; the backend validates the files and limit again.

Attachments are kept only in the current page's memory. File data is sent in the current `/api/chat` request to the
selected model provider, never to MCP tools, diagnostics, sources, URLs, or browser storage, and it is not resent with
later questions. Gemini and the Anthropic-compatible local provider accept attachments. Groq does not; the UI disables
them for a browser-supplied Groq key and the backend rejects Groq attachment requests before model or MCP work.

## Troubleshooting

### `/api/chat` returns 404

Open the URL for the active backend: `http://localhost:8888` in `netlify` mode, `http://localhost:4200` in `nest` mode.

### `ASSISTANT_BACKEND must be one of: netlify, nest`

Fix the value in `apps/chatbot/.env.local` (or the shell variable). Leave it unset for the default `netlify`.

### The send button is disabled

Select Gemini or Groq and enter that provider's key in the assistant UI, or configure a valid provider in
`apps/chatbot/.env.local` and restart `yarn start`.

An attachment cannot be sent by itself; enter a non-empty question. If files are rejected, confirm that there are no
more than three, every file is a supported type, and their combined size is within the limit shown in the assistant.

### The model call fails with `Not Found`

For an Anthropic-compatible proxy, `ANTHROPIC_BASE_URL` must include the API path (for example
`http://localhost:6655/anthropic/v1`), because the SDK appends `/messages`.

### Netlify reports `EALLOWSCRIPTS`

Keep the `NPM_CONFIG_USERCONFIG="$PWD/.npmrc"` prefix in the Netlify command. It makes the plugin installation use this
repository's npm configuration.

### Browser console shows `rum_collection ... ERR_BLOCKED_BY_CLIENT`

This is typically a browser privacy or ad-blocking extension blocking telemetry. It is unrelated to `/api/chat`.

### Enable safe browser traces

Append `?fdGuideDebug=1` to the docs URL, for example:

```text
http://localhost:8888/?fdGuideDebug=1
```

The console traces request timing, response status, and stream event counts. They do not print the API key or message
content.

## Tests

From the repository root:

```bash
yarn nx test assistant-core     # shared handlers: deadlines, bounded bodies, host helpers
yarn nx test docs-functions     # Netlify adapters + full chat/MCP orchestration
yarn nx test chatbot            # Nest server (HTTP bridge, streaming, limits) + start-assistant launcher
yarn nx build chatbot
yarn nx run docs:test
yarn nx run mcp-server:test
```
