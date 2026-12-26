# Krikbuzz Live

A simulated India vs Australia T20 match centre with live scores, interactive replay, fan predictions, chat and scorebook-backed AI answers.

## Explore the match

Open **Match replay** next to the delivery markers. Choose an innings, jump to a four, six or wicket, or select an over in the chart. Move the slider with the arrow keys. Home and End visit the first and most recent saved delivery. The live feed continues in the background. Press Escape or **Return to live** to see the latest score.

The theme switch remembers your choice on this browser. Reduced motion follows your device setting. Enable optional score announcements at the end of the page. The delivery filters let you focus on boundaries or wickets.

## Run locally

Use Node 24.15 or a compatible Node 24 release with built-in SQLite and TypeScript stripping. From this folder in PowerShell run

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open http://127.0.0.1:3000. Rebuild after editing the UI and restart after server changes. No cloud keys required. Stop with Ctrl+C. Only run one simulator against a given database.

Watch as a guest or use Sign in → Create account. For a local admin test, copy .env.example to .env and set an unused ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 12 characters before starting. This creates an account once. Existing accounts are never promoted or overwritten. Keep the database and .env private.

## Checks

- `npm.cmd test` runs scoring, auth, role, replay and 50-client checks on a fresh in-memory server.
- `node test/browser.mjs` after building requires installed Chrome. It starts an isolated server, checks six widths, auth, predictions, theme persistence, keyboard replay, live updates and error recovery, and writes screenshots under playwright-report.
- [Walkthrough practice](WALKTHROUGH.md) and [architecture](ARCHITECTURE.md).

## Scope

Working locally: health, signup, login, logout, roles, demo simulation, current innings batting table, filtered feed, legal-ball scoring, WebSocket replay and live delivery. The visible feed shows up to 36 deliveries from the active innings. All deliveries remain in SQLite. The simulator uses a fixed batting order, simple rotation and single-run extras. It does not model full cricket laws such as free hits or run-outs.

## Predict the over

Sign in and choose a range for the next over. The first delivery locks entries, even a wide. Picks survive reloads. An exact range earns 10 points, an adjacent one earns 3 and the opposite extreme earns 0. Extras count. A shortened final over scores on its actual runs. Picks for overs that never begin are discarded.

- GET /api/matches includes nextPrediction. Overs and innings start at 1.
- POST /api/matches/demo/predictions with a bearer token and `{"innings":1,"over":2,"bucket":"6-10"}` when over 2 is next. Valid buckets are `0-5`, `6-10` and `11+`. The UI also sends the optional cycle to reject stale picks. Success returns 201. Invalid data returns 400, missing login 401 and duplicate or closed picks 409.
- GET /api/matches/demo/leaderboard returns the match cycle and ranked fans. With a bearer token, mine includes your last three picks. Each new demo match starts fresh standings. Ties use exact hits then user ID.

## Fan chat and AI moderation

Run Ollama on the server and install the model with `ollama pull qwen3:1.7b` if missing. Check with `ollama list`. The app uses the local Ollama chat endpoint by default. See .env.example for overrides. A deployed server needs its own reachable model endpoint. Keep it private. Chat sends the display name and proposed message to that endpoint.

Guests can read the latest 50 posts from GET /api/matches/demo/chat. Sign in to POST `{"text":"Great shot!"}` with the bearer token. The limit is 280 characters and five valid submission attempts per account per rolling ten seconds, including blocked attempts. Success returns 201. Invalid input returns 400, no login 401, rejected content 422 and excess attempts 429 with Retry-After. A missing, invalid or timed-out model response returns 503 and the post stays private. Automated moderation can make mistakes.

Run `npm.cmd test` for deterministic moderation tests with a local stub. After building, use `$env:TEST_LIVE_CHAT="1"; node test/browser.mjs` in PowerShell for the real model check across two browser sessions. The app test uses a separate in-memory database.

## Optional hosted AI for small deployments

Set `AI_PROVIDER=groq`, `GROQ_API_KEY` (a server-only secret), and optionally `GROQ_MODEL` for an OpenAI-compatible Groq model supporting strict structured output. The default remains Ollama. Free-tier use is capped in SQLite across restarts: 12 commentary requests, 8 recaps, 24 Ask requests and 36 moderation requests per rolling 24 hours, plus at most 8 total requests per rolling minute. Background requests are viewer-dependent, spaced apart, and cannot consume the reserved interactive quota. When the quota or provider is unavailable, scorebook commentary/answers/recaps remain available and fan posts are not published without moderation. Fan display names/messages and questions may be sent to the configured provider; avoid submitting personal or sensitive information. Monitor actual Groq organization limits and never enable paid billing solely for this demo.

## Commentary and Ask the Match

The same Ollama service handles M6. Set MATCH_MODEL to override qwen3:1.7b. The live feed shows a score-based line immediately. An AI badge marks commentary composed by the model from verified delivery phrases. If the model is offline, slow or returns invalid text, the score-based line remains. Prior matches recorded before M6 are not backfilled.

Open Ask or POST /api/matches/demo/ask with `{"question":"Who is the top scorer?"}`. Responses include answer, source, cycle, innings, overs and seq. The server supports English questions about the score, run rate, leading run scorer, most wickets, target, fours, sixes, boundaries, extras, wickets, last delivery and current or last completed over. It refuses unsupported scopes such as career stats and forecasts. Rankings and boundary counts cover the current match cycle, while score and rate describe the batting side. The limit is five questions per ten seconds per account or guest IP.

After building, run `$env:TEST_LIVE_AI="1"; node test/browser.mjs` in PowerShell with Ollama running to verify live model output in Chrome. The automated suite also injects slow and invalid model replies.

## Innings recaps and bonus features

- **Innings recaps.** After each innings, expand a recap beneath the score. The scorebook immediately supplies three highlights. Ollama selects the summary wording and lead highlight asynchronously. GET /api/matches/demo/summaries returns the two most recent completed innings, each labeled with its match number.
- **Offline scorecard.** Visit once online over HTTPS or localhost and wait for a score. The service worker saves the app shell, and the browser keeps the latest public deliveries. Reload offline for the timestamped batting scorecard. The socket reconnects automatically. Only the active innings scorecard is guaranteed offline.
- **Wicket alerts.** Select the bell, then Enable alerts, to opt in on a supported browser. Repeat to turn them off. The match loops, so alerts continue across demo cycles. The server keeps Web Push keys and subscriptions in the private SQLite database. Use a persistent DB_PATH and configure VAPID_SUBJECT with your contact URL or mailto address. Push depends on notification permission and the browser vendor's service.
- **Voice input.** In Ask, click Ask by voice, dictate in English and review the transcript before submitting. Browser speech recognition may use the browser vendor’s remote service. Typing remains available.

## Two local instances with Redis

Start a Redis server accessible to both processes. In the project folder set REDIS_URL in the private .env file, e.g. redis://127.0.0.1:6379, and use the same absolute DB_PATH and REDIS_CHANNEL for both processes. Run `npm.cmd start` in the first terminal. Once it is listening, open a second PowerShell terminal in the same directory and run

```powershell
$env:HUB_ONLY="1"
$env:PORT="3001"
npm.cmd start
```

The second instance shares the local SQLite file. Run exactly one simulator. This configuration supports two processes on one host. Independent hosts require shared database infrastructure. The default single-process mode needs no Redis.

For the isolated cluster test, set TEST_REDIS_URL to a Redis test endpoint or set REDIS_SERVER to a portable redis-server executable path. Run `npm.cmd run test:cluster`. This uses a fresh database, unique channel, 25 clients per server and cross-instance replay. Latencies measured on loopback do not establish public performance.

## Linux deployment

Use a single Linux VM with Docker Engine and Compose v2. Start with 2 vCPUs, 4 GB RAM and at least 20 GB free storage. Benchmark Qwen under load and monitor disk usage. Point a DNS hostname at the VM and allow public TCP 80 and 443. Restrict SSH to the operator. Only Caddy publishes ports. Keep Node private because it trusts one proxy in this configuration.

From a clean checkout on the VM, set DOMAIN in a private .env file to the bare hostname, without a protocol or path. For an admin account set ADMIN_EMAIL and ADMIN_PASSWORD before the first start. Use a unique password of at least 12 characters. Changing the variables later will not reset an existing account.

```sh
docker compose config --quiet
docker compose build
docker compose up -d ollama
docker compose exec -T ollama ollama pull qwen3:1.7b
docker compose exec -T ollama ollama run qwen3:1.7b 'Reply with OK'
docker compose up -d --wait
docker compose ps
```

The simulator initializes the shared SQLite volume before the second hub starts. Caddy handles HTTPS and distributes WebSocket connections across the two processes. Redis carries events, while SQLite holds the durable history. Back up the scorebook volume privately with both app processes stopped or use SQLite online backup. Keep the volumes during upgrades. Removing them loses accounts, history, push keys, model files and certificates.

From a separate machine with Node 24, synchronized time and dependencies installed, run `node test/live.mjs https://YOUR_HOSTNAME` against your own deployment. This opens 50 sockets, checks three live deliveries per fan after connection setup and compares replay with HTTP history. Repeat after restarting both app processes and verify sequence continuity. Also test signup, chat moderation, AI answers and commentary in a private browser window. HTTP health alone does not check inference or simulator progress.

Production hosting, deployment tests, test logins for judges and broader accessibility checks remain open. Tests exercise the offline reload, simulated voice transcript, Web Push request construction and a synthetic service-worker push. Real microphone recognition and external push delivery require device validation.

## AI usage log

December 24 — Codex prepared Docker Compose, the Caddy proxy and a read-only 50-client deployment check. Container startup and public performance still need verification on a host.

December 24 — Codex implemented Redis relay, innings summaries, offline caching, opt-in Web Push and voice input. Tested the recap with local Qwen, ran two Node instances against a temporary Redis server, and used simulated browser inputs for voice and notifications.

December 24 — Codex redesigned the match centre, added keyboard-accessible replay and tested light and dark layouts in Chrome. OpenAI image generation created the cricket banner. The bundled WebP is decorative. All live scores and controls are rendered separately.

December 24 — Codex implemented M6, including constrained Qwen commentary and scorebook-backed answers. Early model tests confused some question types. The server now verifies scope before sending answer choices and checks all returned fields. Tests include fabricated statistics, delayed inference and replay.

December 24 — Codex implemented M5 chat, limits and moderation. GPU warm-up timed out on the development machine. CPU inference worked with Qwen3 1.7B. A two-browser check verified approval, rejection and history after reload. Larger moderation evaluations remain open.

December 24 — Codex added prediction storage, scoring, standings, UI and tests. Automated checks cover duplicate requests, a wide opening the over, a shortened chase, new matches and browser reloads.

December 21 — Codex generated the initial implementation, stadium SVG, tests and documentation from the supplied brief. Browser testing caught the signup mode persisting after logout. Codex reset it and reran the test. Suhas should review each module, run the exercises and record subsequent changes here before submission.
