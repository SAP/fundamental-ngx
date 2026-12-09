# Deploying the documentation assistant to SAP BTP (Cloud Foundry)

```
browser ──▶ fd-assistant-approuter ──/api/*──▶ fd-assistant-chatbot ──▶ SAP AI Core (Claude Haiku)
            (SAP ID login, docs UI)             (NestJS, internal route)
```

| Piece                    | What it is                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `fd-assistant-chatbot`   | The NestJS API (`apps/chatbot`). Internal route only, bound to the `ai-core` service instance. |
| `fd-assistant-approuter` | `@sap/approuter`: login, serves the docs UI (static), forwards `/api/*` to the chatbot.        |
| `fd-assistant-xsuaa`     | XSUAA instance (`xs-security.json`) the approuter uses for the login.                          |
| `ai-core`                | An existing SAP AI Core instance with a running Claude Haiku deployment (default: Haiku 4.5).  |

The chatbot trusts the AI Core service **binding** (`VCAP_SERVICES`) only; browser-supplied keys are not needed and the
UI hides its API key panel when the server provides the model.

## 1. Build and package

```bash
yarn build:btp                        # builds chatbot + docs, then assembles dist/btp/{chatbot,approuter}
node scripts/build-btp.js --assemble-only   # re-package existing builds only
```

The docs build is the slow part (several minutes, 8 GB heap).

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
# the chatbot only has an internal route; allow the approuter to call it:
cf add-network-policy fd-assistant-approuter fd-assistant-chatbot --protocol tcp --port 8080
```

If a route is already taken (hostnames on `cfapps.eu12.hana.ondemand.com` are shared), set a unique `route:` for
`fd-assistant-approuter` in the manifest.

## 5. Verify

1. `cf apps` shows both apps as `started`; `cf logs fd-assistant-chatbot --recent` shows `Nest application successfully started`.
2. Open `https://<approuter-route>`: you are redirected to the SAP login, then see the docs with the assistant. The
   assistant must not ask for an API key.
3. Ask a question: the answer must **stream** in (not appear all at once). If it arrives in one piece, the approuter is
   buffering the response; check its compression settings.
4. Rate limiting is per user: `TRUST_PROXY_HOPS=1` trusts only the approuter. If every user shares one limit, the
   forwarded client address is not what is expected; inspect it before raising the number (a higher value lets users
   spoof their address).

## Configuration (chatbot environment)

| Variable                | Default                       | Purpose                                             |
| ----------------------- | ----------------------------- | --------------------------------------------------- |
| `TRUST_PROXY_HOPS`      | `0`                           | Reverse proxies whose `X-Forwarded-For` is trusted. |
| `CHAT_MODEL`            | `anthropic--claude-4.5-haiku` | AI Core model name (a deployment must be running).  |
| `AICORE_RESOURCE_GROUP` | `default`                     | AI Core resource group.                             |

## Known limits

- Attachments are not supported with AI Core; the UI disables them and the server returns 400.
- The chatbot bundle needs its npm dependencies at runtime; the buildpack installs them from the generated
  `package.json` (there is no lockfile, so versions below the pinned top-level ones can drift between deployments).
