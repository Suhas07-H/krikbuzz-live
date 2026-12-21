# Krikbuzz Live

A simulated India vs Australia T20 match centre. Day 1 local build, December 21.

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
- `node test/browser.mjs` after building requires installed Chrome. It starts an isolated server, checks layouts, signup, logout and login, and writes temporary screenshots under dist. Rebuild before deploying.
- [Walkthrough practice](WALKTHROUGH.md) and [architecture](ARCHITECTURE.md).

## Scope

Working locally: health, signup, login, logout, roles, demo simulation, current innings batting table, filtered feed, legal-ball scoring, WebSocket replay and live delivery. Scoreboard uses the latest 36 deliveries of the active innings for its visible feed. All deliveries remain in SQLite. The simulator uses a fixed batting order, simple rotation and single-run extras. It does not model full cricket laws such as free hits or run-outs. Delivery descriptions are deterministic.

Still to build: predictions, leaderboard, chat, AI moderation, commentary and grounded Q&A. Production storage, hosting, deployment tests, test logins for judges, broader accessibility checks and bonus features remain open.

## AI usage log

December 21 — Codex generated the initial implementation, stadium SVG, tests and documentation from the supplied brief. Browser testing caught the signup mode persisting after logout. Codex reset it and reran the test. Suhas should review each module, run the exercises and record subsequent changes here before submission.
