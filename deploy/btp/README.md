# Deploying the documentation assistant to SAP BTP (Cloud Foundry)

```
browser ──▶ fd-assistant ─────────────────────────────────────────┐
            (one app)                                              │
              ├─ approuter   SAP ID login, docs UI, on the CF port │
              └─ chatbot     NestJS /api/*, on a loopback port ◀───┘  forwarded over localhost
                                   └──▶ SAP AI Core (Claude Haiku)
```

The approuter and the chatbot run **in one container** (launched by `start-cf.js`). The approuter forwards `/api/*` to
the chatbot over `localhost`, so no app-to-app network policy (`cf add-network-policy`, which needs the `network.write`
UAA scope) is required.

| Piece                | What it is                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `fd-assistant`       | One CF app: the `@sap/approuter` (login + docs UI) and the NestJS API (`apps/chatbot`).       |
| `fd-assistant-xsuaa` | XSUAA instance (`xs-security.json`) the approuter uses for the login.                         |
| `ai-core`            | An existing SAP AI Core instance with a running Claude Haiku deployment (default: Haiku 4.5). |

The chatbot trusts the AI Core service **binding** (`VCAP_SERVICES`) only; browser-supplied keys are not needed and the
UI hides its API key panel when the server provides the model.

## 1. Build and package

```bash
yarn build:btp                              # builds chatbot + docs, then assembles dist/btp/app
node scripts/build-btp.js --assemble-only   # re-package existing builds only
```

The docs build is the slow part (several minutes, 8 GB heap). `dist/btp/app` contains `main.js` (chatbot),
`start-cf.js` (launcher), `xs-app.json` (routing), `resources/` (docs UI) and a merged `package.json`.

## 2. Log in and target a space

```bash
cf login --sso -a https://api.cf.eu12.hana.ondemand.com -o <org> -s <space>
cf services        # `ai-core` (aicore) must be listed in this space
```

## 3. Create the login service (once)

```bash
cf create-service xsuaa application fd-assistant-xsuaa -c deploy/btp/xs-security.json
```

No scope is required, so **any valid SAP ID** (including customers and partners) can sign in. To restrict access, add
scopes and role templates to `xs-security.json` and assign the role collection to the right users or groups.

## 4. Push

```bash
cf push -f deploy/btp/manifest.yml
```

No network policy is needed: the approuter talks to the chatbot inside the same container. If the route is already
taken (hostnames on `cfapps.eu12.hana.ondemand.com` are shared), set a unique `route:` for `fd-assistant` in the
manifest.

## 5. Verify

1. `cf apps` shows `fd-assistant` as `started`; `cf logs fd-assistant --recent` shows both `[start-cf]` children up and
   `Nest application successfully started`.
2. Open `https://<route>`: you are redirected to the SAP login, then see the docs with the assistant. The assistant
   must not ask for an API key.
3. Ask a question: the answer must **stream** in (not appear all at once). If it arrives in one piece, the approuter is
   buffering the response; check its compression settings.
4. Rate limiting is per user: `TRUST_PROXY_HOPS=1` trusts only the in-container approuter. If every user shares one
   limit, the forwarded client address is not what is expected; inspect it before raising the number (a higher value
   lets users spoof their address).

## Configuration (environment)

| Variable                | Default                       | Purpose                                                    |
| ----------------------- | ----------------------------- | ---------------------------------------------------------- |
| `TRUST_PROXY_HOPS`      | `0` (manifest sets `1`)       | Reverse proxies whose `X-Forwarded-For` is trusted.        |
| `CHATBOT_PORT`          | `8081`                        | Loopback port the chatbot listens on inside the container. |
| `CHAT_MODEL`            | `anthropic--claude-4.5-haiku` | AI Core model name (a deployment must be running).         |
| `AICORE_RESOURCE_GROUP` | `default`                     | AI Core resource group.                                    |

## Known limits

- Attachments are not supported with AI Core; the UI disables them and the server returns 400.
- The chatbot bundle needs its npm dependencies at runtime; the buildpack installs them from the generated
  `package.json` (there is no lockfile, so versions below the pinned top-level ones can drift between deployments).
