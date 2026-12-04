# Hermes Web Gateway

**Hermes Web Gateway** is a local OpenAI-compatible router. Hermes Agent is the default, documented client, but any harness that accepts a custom OpenAI base URL can use it (see [Use it from any harness](#use-it-from-any-harness-not-only-hermes)). Instead of installing a Hermes extension in Chrome and connecting it with Native Messaging, it opens a dedicated, persistent browser profile and uses the web sessions you sign into there. No provider API key is required; normal provider account limits, plans, policies, and website changes still apply.

> **Status: experimental preview, not production-validated.** The local gateway, browser-session manager, Hermes provider profile, and adapters for 11 web providers are implemented. Automated tests cover the local HTTP contract and adapter logic. No provider website, Playwright-controlled login, real Hermes runtime, or end-to-end generation has yet been validated in a real user environment. Do not assume any provider works until it is tested.

## Architecture

```text
Hermes Agent
   │ OpenAI-compatible request
   ▼
http://127.0.0.1:20128/v1  — local Hermes Web Gateway
   │ authenticated localhost API
   ▼
Playwright-controlled Chrome/Edge profile
   │ signed-in website session; provider-specific web request
   ▼
Provider website
```

The gateway is a local Node.js process. It launches Chrome or Edge with a **separate profile** under the Hermes home directory, so you sign in once in that window and the session persists there. It does not reuse or copy cookies from your normal Chrome profile. The Chrome extension, Native Messaging host, and Hermes API server are not required for this route.

The local API accepts model IDs in the form `provider-id:model-id`. The current adapter set is `chatgpt-web`, `claude-web`, `deepseek-web`, `doubao-web`, `gemini-web`, `glm-web`, `glm-intl-web`, `kimi-web`, `qwen-cn-web`, `qwen-web`, and `rakuten-web`. These adapters use unofficial website protocols that can change at any time. A cookie indicator in the dashboard is only a heuristic; it does not prove a valid account or successful inference.

## Requirements

- Hermes Agent installed.
- Node.js 22 or newer and npm.
- Python 3.11+ for the profile installer.
- Google Chrome or Microsoft Edge installed. Playwright Core controls the installed browser; this project does not download a separate browser.
- A user account/session on whichever provider site you want to use.

## Drive the same browser window (recommended)

The two-step route below is the only way to have provider tabs open **inside one existing Chrome window** instead of a second, cookie-less profile:

```powershell
# Terminal 1 — starts a Chrome window the gateway may control (its own persistent profile)
npm run chrome:debug

# Sign in to the provider sites in the window that opens, then leave it open.
# Terminal 2 — the gateway attaches to that window
npm run gateway
```

Notes specific to this route:

- Chrome only accepts remote debugging on a **non-default** profile directory (Chrome 136+ security rule), so this window uses `%USERPROFILE%\.hermes\browser-sessions\debug-profile`. Signing in once is enough: that profile persists between runs, and the gateway never creates another one.
- It is impossible to attach to the Chrome you opened normally: a browser started without `--remote-debugging-port` exposes no control channel at all.
- Clicks on **Ouvrir la session web** now reuse an existing tab on the provider site when there is one; otherwise the tab opens in this same window.
- The gateway never closes your window when it stops; it only detaches.
- Different port or endpoint: `HERMES_DEBUG_PORT=9333 npm run chrome:debug` together with `npm run gateway -- --attach http://127.0.0.1:9333`.

## Use your existing Chrome/Edge sessions

By default the gateway opens a **dedicated profile**: clean, isolated, and separate from your normal browser. That profile cannot see the sites you are already signed into.

If you would rather reuse the sessions you already have, run the gateway against your real browser profile:

```powershell
npm run gateway:chrome     # copies your Chrome profile named "Default"
npm run gateway:edge       # copies your Edge profile named "Default"
```

Or choose explicitly:

```powershell
$env:HERMES_BROWSER_PROFILE = "chrome"
$env:HERMES_BROWSER_PROFILE_NAME = "Profile 1"   # only if you use a non-default Chrome profile
npm run gateway
```

What happens then, and why it is a **copy**:

- Chrome/Edge locks a profile while it runs, so a second process cannot open it. The gateway therefore copies `Local State` and the chosen profile folder (cookies, storage, preferences) into `%USERPROFILE%\.hermes\browser-sessions\profile-backup\<mode>` and opens that copy with `--profile-directory`.
- Your real profile is only read, never modified, and never deleted. The copy contains your cookies, so treat the Hermes folder as private.
- Close Chrome/Edge completely before starting a profile-mode gateway. A stale lock is reported with a clear message.
- Sign-ins performed inside the gateway window persist in the copy for the next run, not in your everyday browser. Re-run the gateway after signing in elsewhere to refresh the copy.
- `HERMES_PROFILE_SNAPSHOT=0` skips the copy and points the gateway at the live profile directory: only do this when Chrome/Edge is fully closed, since Chrome will otherwise refuse to start.
- `HERMES_CHROME_USER_DATA` / `HERMES_EDGE_USER_DATA` override the detected user-data directory (portable or custom installs).

There is no way to attach the gateway to an *already running* Chrome window: a browser started without automation flags exposes no control channel. The two supported routes are the dedicated profile and the copied real profile.

## Signing in with Google

Google blocks “Sign in with Google” inside browsers that identify themselves as automated. Version 0.7.0 hides those markers (`--enable-automation` removed, `AutomationControlled` disabled, `navigator.webdriver` reported as false) so a normal sign-in can succeed. Nothing else about your account is changed.

If Google still refuses the sign-in:

1. Sign in with an **email address and password** on the provider instead of the Google button (DeepSeek, ChatGPT and most sites offer both).
2. Start the debug window once (`npm run chrome:debug`) and sign in to Google **in that window**: the gateway then drives the same window and reuses the session.
3. Use `npm run gateway:chrome` to copy a profile where you are already signed in; Google only sees a restored cookie, not a fresh login.

Never paste your Google password into the gateway or into a chat: it is only ever typed on Google's own page.

## Troubleshooting

- **“Jeton d’interface manquant ou périmé”** — the dashboard you are looking at was loaded before the current gateway started, or it was opened through another host. Refresh `http://127.0.0.1:20128`; the anti-CSRF token changes on every gateway restart, so an old tab must be reloaded. The dashboard token is a random per-process secret, not your provider credential.
- **“Aucun navigateur à piloter sur http://127.0.0.1:9222”** — the attach route needs the debug window: run `npm run chrome:debug` first, leave it open, then start the gateway.
- **A request lands on the wrong GLM/Qwen platform** — `glm-intl-web` is `chat.z.ai`, `glm-web` is `chatglm.cn`; `qwen-web` is `chat.qwen.ai`, `qwen-cn-web` is the mainland console. The dashboard now prints each provider's host next to its model id. A request always runs on its provider's own origin, so the wrong platform can no longer receive it.
- **The provider site opens signed out** — you are using the dedicated profile. Switch to `npm run gateway:chrome` (or `edge`) to reuse your existing sessions, after closing that browser.
- **No browser window opens** — Chrome/Edge was not found. Install it, or set `HERMES_BROWSER_EXECUTABLE` to the full `chrome.exe`/`msedge.exe` path and restart the gateway. The gateway never downloads a browser.
- **A provider says the session is unverified** — sign in inside the dedicated window, keep it open, then refresh the dashboard. The cookie indicator is only a heuristic.
- **Requests fail with a provider error** — the website protocol may have changed, or the account may not have access to that model. Report the exact message; nothing is silently retried with another provider.

## Install and run on Windows

Extract this project to a permanent folder. Open PowerShell in that folder and run:

```powershell
npm ci
py -3 .\gateway\install.py --hermes-home "$HOME\.hermes"
npm run gateway
```

The installer copies the Hermes provider profile and preserves or creates a local bearer credential in Hermes `.env`; it never prints the credential. Restart Hermes Agent/Desktop after installation so it loads the provider profile. Keep the project folder in place while running the gateway. If Chrome is installed in a nonstandard location, set `HERMES_BROWSER_EXECUTABLE` to its executable path before starting the gateway.

Always run `npm run gateway` from the folder you just extracted, so the gateway code matches the dashboard you open. The dashboard shows its version next to the title and `/health` reports the same `version`; if those differ from the archive you downloaded, an older gateway is still running or the files were not replaced.

Open `http://127.0.0.1:20128` in your normal browser. Choose **Ouvrir la session web** for a provider. The gateway opens its dedicated browser window; sign in there. The dedicated profile is stored under `$HOME\.hermes\browser-sessions` (on Windows, usually `C:\Users\<you>\.hermes\browser-sessions`). Repeat for any other provider. Keep the gateway running while Hermes uses it.

On Linux/macOS, run `npm ci`, `python3 gateway/install.py`, then `npm run gateway`; the gateway tries to locate Chrome/Edge. Set `HERMES_BROWSER_EXECUTABLE` if auto-detection does not find your browser.

## Guided first run (do this once)

After signing in to your providers, verify the whole chain before touching Hermes:

```powershell
npm run gateway:check
```

This reads the local credential from your Hermes `.env` (it prints the model list, never the token), lists the 11 models, and sends one real request. Expected tail:

```text
Modèles proposés (11) :
  - gemini-web:gemini-3-flash
  ...
  - glm-web:GLM-5-Turbo
  - glm-intl-web:GLM-5-Turbo
  ...
Réponse en 4.2s :
OK

Le tour complet a fonctionné. Tu peux sélectionner ce modèle dans Hermes.
```

Model ids are case-sensitive in the list but the checker accepts any casing. Pick another model with `node scripts/check-gateway.mjs glm-intl-web:GLM-5-Turbo "Bonjour"`. If it fails, the message names the cause (gateway stopped, wrong credential, provider error) — fix that before configuring Hermes, since Hermes would show the same error.

Then configure Hermes in `%USERPROFILE%\.hermes\config.yaml` (keep a backup first):

```yaml
model:
  provider: hermes-browser
  model: glm-web:GLM-5-Turbo
```

Restart Hermes Desktop/Agent so it reloads the provider profile, then send a message in Hermes. The gateway terminal should log the request, and the answer must come from the provider site you are signed into.

Sign-in mapping for the sites you already opened: **chat.z.ai → `glm-intl-web`**, **chatglm.cn → `glm-web`**, **chat.deepseek.com → `deepseek-web`**, **chatgpt.com → `chatgpt-web`**, **gemini.google.com → `gemini-web`**, **claude.ai → `claude-web`**, **kimi.com → `kimi-web`**, **chat.qwen.ai → `qwen-web`**, **doubao.com → `doubao-web`**, **chatglm.cn → `glm-web`**, **rakuten.co.jp → `rakuten-web`**.

## Use it from any harness (not only Hermes)

The gateway is a plain OpenAI-compatible API. Hermes is one client among others: nothing in the endpoint requires it, and the local credential is just a bearer token.

```text
Base URL : http://127.0.0.1:20128/v1
API key  : the value of HERMEXTENT_BRIDGE_TOKEN in %USERPROFILE%\.hermes\.env
Models   : GET /v1/models  (e.g. glm-intl-web:GLM-5-Turbo, or the bare alias GLM-5-Turbo)
```

Retrieve the key without printing it into a shell history you share:

```powershell
node -e "const t=require('fs').readFileSync(process.env.USERPROFILE+'\.hermes\.env','utf8');console.log(t.match(/^HERMEXTENT_BRIDGE_TOKEN=(.*)$/m)[1])"
```

### Clients that work with an OpenAI base URL

| Harness | How to point it at the gateway |
| --- | --- |
| **Hermes Agent** | `model.provider: hermes-browser` in `config.yaml` (see below) |
| **OpenBot (self-hosted coworkers)** | Server settings → Providers → **Custom provider** (base URL `http://127.0.0.1:20128/v1`, model id from `/v1/models`), or in the environment: `OPENAI_BASE_URL=http://127.0.0.1:20128/v1`, `OPENAI_API_KEY=<token>`, `COPILOTKIT_OPENAI_API=chat`. Keep Bots on **Chat Completions**: `BOT_RESPONSES_API=true` is for OpenAI-hosted models and is unnecessary here. |
| **Qoder (desktop app 0.1.8+)** | Settings → Models → **+ Add** → Provider → Custom → **OpenAI Compatible** → **Chat Completions API** → Base URL `http://127.0.0.1:20128/v1`, API key = token, Model ID typed exactly (e.g. `glm-intl-web:GLM-5-Turbo`) → *Validate and add model*. Qoder also offers a *Responses API* entry: `/v1/responses` is implemented, but prefer Chat Completions, which is the better-tested path. The **Qoder IDE** (1.x) and **Qoder CLI** only expose preset providers without a Base URL field — use the desktop app, or an IDE that accepts a custom endpoint. |
| **Cline / Roo Code (VS Code)** | Provider: *OpenAI Compatible* → Base URL `http://127.0.0.1:20128/v1`, API key = token, model `glm-intl-web:GLM-5-Turbo`. Enable “supports images/tools” only once you have tested them. |
| **Continue.dev** | In `config.yaml`: `provider: openai`, `apiBase: http://127.0.0.1:20128/v1`, `apiKey: <token>`, `model: deepseek-web:deepseek-chat` |
| **OpenAI Codex CLI / SDKs** | `OPENAI_BASE_URL=http://127.0.0.1:20128/v1` and `OPENAI_API_KEY=<token>`; any OpenAI SDK works with `base_url` set the same way. Codex builds that only speak `/v1/responses` are covered by the Responses endpoint below. |
| **LangChain / LlamaIndex / LiteLLM** | `ChatOpenAI(base_url=..., api_key=...)`, `litellm.completion(model="openai/glm-intl-web:GLM-5-Turbo", api_base=...)` |
| **Aider** | `aider --openai-api-base http://127.0.0.1:20128/v1 --openai-api-key <token> --model glm-intl-web:GLM-5-Turbo` |
| **Anything with a “custom OpenAI endpoint” field** | Same three values: base URL, bearer token, model id from `/v1/models` |

### Compatibility rules

- Two endpoints are implemented: `POST /v1/chat/completions` (primary) and `POST /v1/responses` (translated to the same router; supports `instructions`, `input` as string or message array, function tools, and SSE events `response.created` → `response.output_text.delta` → `response.completed`). Pick whichever your harness offers; Chat Completions is the better-tested path.
- Model ids may be sent as `provider:model` (preferred), `provider/model`, or the bare model id listed in `/v1/models` — whichever your harness lets you type.
- Streaming (`stream: true`, SSE with `data: [DONE]`) and non-streaming are both supported; a final usage chunk is sent with an estimated token count, because websites do not report real usage.
- `tools` / `tool_calls` are translated to the XML convention the web adapters understand. Tool calling depends on the provider's adapter and is **not** guaranteed; test before relying on it.
- CORS preflight is answered, so browser-based harnesses on `localhost` can call the gateway. Every real call still needs the bearer token.
- One gateway process drives one browser window. Concurrent requests to the same provider are serialized; different providers run in parallel.
- The response header `X-Hermes-Upstream` names the website that answered, which makes it obvious which platform served a request.

### Known non-goals

- No `/v1/embeddings`, `/v1/images`, `/v1/audio`, and no Anthropic `/v1/messages` endpoint: the web sessions expose chat completions only. `/v1/responses` is a translation layer over chat completions, not a native implementation — stateful features (`previous_response_id`, `store`, background mode) are not supported.
- Harnesses that require a hosted tool protocol (web search, computer use, code interpreter executed server-side) will not find it here; tools are plain function calls translated to the adapters.
- No automatic fallback/routing across providers (the OmniRoute-style router layer). The model you send is the model that answers; a failure is reported, never silently retried elsewhere.
- No shared multi-user server: loopback only, one local user.

## Configure Hermes

The installer places the `hermes-browser` provider profile in the Hermes home directory. Select it in Hermes, for example:

```yaml
model:
  provider: hermes-browser
  model: gemini-web:gemini-3-flash
```

Choose any listed provider/model supported by the current website adapter. Model identifiers and website availability may change. The `HERMEXTENT_BRIDGE_TOKEN` used by the Hermes profile is a **local gateway password**, not a provider API key. It stays in Hermes `.env`; do not paste or publish it. The gateway binds only to `127.0.0.1`, checks the bearer credential, and rejects non-loopback hosts.

## Commands and endpoints

```sh
npm ci
npm run build:gateway  # bundle the shared web-provider code
npm run gateway        # build the provider bundle and start the gateway
npm test               # automated tests; no logged-in provider session is used
npm run check          # build, typecheck, tests, and npm audit
```

- Dashboard: `http://127.0.0.1:20128/`
- Health: `http://127.0.0.1:20128/health`
- Models: `GET /v1/models` (local bearer credential required)
- Completions: `POST /v1/chat/completions` (local bearer credential required; streaming and non-streaming)

The process can be stopped with Ctrl+C. To sign out, use the provider website in the dedicated browser profile. To remove sessions, stop the gateway and remove only the `browser-sessions` directory after confirming you no longer need those logins. Do not delete Hermes `.env` as part of routine troubleshooting; it may contain other settings.

## Migration from the 0.1.0 Chrome-extension prototype

Do not remove the old extension until the gateway has started, the Hermes profile has been updated, and at least one real web-session request has succeeded. After that:

1. Remove **Hermes Browser** from `chrome://extensions`.
2. From the project folder, unregister the old Native Messaging host with `py -3 .\companion\uninstall.py --browser chrome` (Windows) or `python companion/uninstall.py --browser chrome` (macOS/Linux).
3. Do **not** add `--remove-plugin` or `--remove-token`: the new gateway still uses the `hermes-browser` provider profile and the local bearer credential in Hermes `.env`.

This cleanup does not erase the dedicated `browser-sessions` profile. Sign out in the dedicated browser or remove only that directory if you intentionally want to delete its website sessions.

## Security and provider limitations

- The gateway listens only on IPv4 loopback (`127.0.0.1`); it is not a LAN or public proxy. The API requires the local bearer credential and validates the host header.
- Provider sessions are saved by the browser in the dedicated `browser-sessions` profile. Anyone with access to that Windows/macOS/Linux user account may be able to use those sessions. Protect the OS account and profile directory.
- The dashboard's cookie badges are best-effort indicators only. Some providers store authentication in local storage or rotate cookies; a badge is not proof of a valid session.
- Web protocols are unofficial and may be incompatible with provider terms, change without notice, hit account limits, or trigger security checks. This project does not bypass subscriptions, quotas, or provider controls.
- The gateway does not promise all Hermes capabilities at this stage. Tool calls are translated through provider prompts and parsers; approvals, files, images, audio, long-running tasks, and other Hermes surfaces need their own verified end-to-end work.
- The original MV3 extension and Native Messaging companion remain in the repository as a legacy experimental path, but are no longer required by the primary gateway setup. Do not install both as if they were the same route: the extension uses the old Native Messaging relay while the gateway uses port 20128.

## Validation status

See [the capability matrix](docs/capability-matrix.md) and [validation log](docs/validation-log.md). Unit/integration tests use synthetic provider payloads and a temporary local Hermes home. They do not establish that a site currently accepts the request, that a session is valid, that Playwright injection works under the site's current browser policy, or that a real Hermes tool call completes. Those tests must be performed with explicit user accounts and documented individually before a production claim.

## Development

Provider definitions, stream adapters, and parsers are currently shared with the legacy extension under `extension/src/background/web-providers/`. The gateway bundles these sources with esbuild, then runs provider fetch handlers inside a same-origin page in the dedicated browser context so website cookies and page-only state remain available. `gateway/provider-entry.ts` is the bundling boundary; `gateway/server.mjs` implements the local OpenAI-compatible router; `gateway/browser-session.mjs` owns the persistent browser context and login pages.

```sh
npm ci
npm run check
```

Third-party notices for ChromeClaw and Hermes source are preserved in `THIRD_PARTY_NOTICES.md`.
