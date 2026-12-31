# SuperOver

SuperOver is a mobile-first cricket match centre for the AccioJob India AI Open Round 2. The project includes an isolated cricket scoring engine, a live match simulator and backend, a live match centre, and a browser demo.

## Run locally

Use Node.js 24 and npm. Run each command block from the repository root. Keep `packages/cricket-domain` and `data/` in the checkout. The backend compiles the shared scorer and reads the calibrated weights at startup.

**Backend (live feed)**

```sh
cd packages/backend
npm ci
npm run dev
```

For a local run, leave `DATABASE_URL` unset and use the default development environment. The backend listens on `http://127.0.0.1:5198` and starts the looping demo automatically. `npm run dev` compiles and starts the server. Keep it running while starting the web app in another terminal.

| Backend environment variable | Default / purpose |
| --- | --- |
| `HOST` | `127.0.0.1`; listening address |
| `PORT` | `5198`; HTTP and WebSocket port |
| `DATA_DIR` | Local JSON store directory. Defaults to `packages/backend/data/`. |
| `DATABASE_URL` | Server-only PostgreSQL URI. Setting it selects Postgres. Render and `NODE_ENV=production` require it. |
| `DATABASE_CA_PEM` | Public Supabase root CA in PEM format for pooler TLS verification. |
| `SUPABASE_URL` | Supabase project URL used for `/auth/v1/*` calls. |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable API key sent with Auth requests. |
| `FRONTEND_ORIGIN` | Exact browser origin without a trailing slash, added to the allowed CORS origins. |

The server reads process environment variables. [The backend environment example](packages/backend/.env.example) lists the Render settings. Keep database credentials out of Vite variables. Live authentication requires the PostgreSQL store, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Without them, auth routes return 503 and public reads stay available. The backend does not return refresh tokens, so a client logs in again after the access token expires.

**Web app**

```sh
cd packages/web
npm ci
npm run dev
```

Open `/` at the URL printed by Vite to watch the live match as a guest. The live page loads the current match cycle with `?cycle=current` and uses the backend for signup and login. Choose **Demo** to open `/demo` and try deterministic browser fixtures without a backend. In development, `VITE_API_BASE_URL` defaults to `http://localhost:5198` and `VITE_MATCH_ID` defaults to `demo`. If localhost resolves to IPv6, set `VITE_API_BASE_URL=http://127.0.0.1:5198` before starting Vite.

Production builds default to the page origin. A same-origin proxy must forward both `/api/` requests and `/ws` upgrades. The included Vercel rewrites serve `/demo` only. The backend sets CORS headers for `FRONTEND_ORIGIN` and localhost or loopback origins only. Allowed methods are `GET`, `POST` and `OPTIONS`, and allowed headers are `Content-Type` and `Authorization`.

## Demo fixture logins

Open `/demo` to try the following accounts.

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@example.com` | `memememe` |
| Fan | `superover-smoke-user@example.com` | `test@1122` |

**Demo test logins**

These accounts exercise browser fixtures at `/demo`. Live sign-in uses Supabase accounts through the backend.

| Fan | Email | Demo password |
| --- | --- | --- |
| Ananya Rao | `ananya@demo.superover.local` | `demo-pass-1` |
| Rohan Kulkarni | `rohan@demo.superover.local` | `demo-pass-2` |


To try a prediction, open **Sign in**, expand **Demo tools · Auth** below the form, and select **Use Ananya**. Sign in, return to the match, and pick a range in Predict. Select **Submit prediction**, then **Confirm prediction**. Use **Simulate over already started** in the prediction tools to exercise the rejection. Chat and Ask each have their own fixture controls.

**Cricket domain**

```sh
cd packages/cricket-domain
npm ci
npm run typecheck
npm test
npm exec -- tsc --noEmit -p verification/tsconfig.json
npm exec -- vitest run --config verification/vitest.config.ts
npm run build
```

The domain verification report records the [213 passing tests on the merged WP4 revision](packages/cricket-domain/VERIFICATION_REPORT.md), including 1,000 seeded matches with replay and invariant checks. Run the web checks from `packages/web` with `npm test`, `npm run typecheck`, and `npm run build`.

## Live backend

The simulator uses the shared cricket domain and finalized 18-outcome probability table, targeting one delivery every 2.7 seconds. Five-over innings and successive matches advance automatically under the public match ID `demo`, with a persistent, increasing global sequence number.

| Interface | Behavior |
| --- | --- |
| `GET /api/health` | Returns `{"status":"ok"}` when healthy; HTTP 503 when unhealthy. |
| `HEAD /api/health` | Returns the same 200 or 503 status without a body. |
| `GET /api/matches` | Returns `{"matches":[{"id":"demo"}]}`. |
| `GET /api/matches/demo/balls?since=0` | Returns `{"balls":[...]}` with persisted frames after the exclusive cursor in ascending sequence order. |
| `GET /api/matches/demo/balls?cycle=current` | Returns the same envelope with only the active cycle's deliveries, including both innings when available. The list is empty before the first delivery. |
| `WS /ws?matchId=demo&since=0` | Replays persisted frames after the cursor, then streams live deliveries. |
| `POST /api/auth/signup` | Creates a Supabase account and profile; returns 201 with `token` and `user` (`id`, `email`, `name`, `role`). |
| `POST /api/auth/login` | Verifies credentials and repairs a missing profile; returns 200 with `token` and `user`, or 401 for invalid credentials. |

Ball requests return `{"error":"..."}` with 400 for an invalid match ID, cursor or cycle selector, including a request that combines `cycle` and `since`. An unknown match returns 404 and an unavailable store returns 503.

Auth requests are JSON with a 16 KiB body limit and a five-second provider timeout. Signup requires a name and a password of at least six characters that is not whitespace-only. Each process allows five signup and twenty login attempts per client, and three signup and five login attempts per normalized email, in a 15-minute window; restarts reset the counters. On Render, the client is the first valid `X-Forwarded-For` address; otherwise it is the socket address. `requireAuth` rejects missing, expired or revoked bearer tokens with 401, and `requireAdmin` adds a 403 for non-admins. Downstream routes still need to call these guards.

To check replay, read the last `seq` from the HTTP response and reconnect to `/ws?matchId=demo&since=<seq>` using that value. The first new frame should have the next sequence number. If you disconnect for several deliveries, reuse the last sequence you applied to receive the missed frames in order.

Local development uses an append-only `balls.ndjson` log and a `state.json` snapshot. Postgres stores the original match configuration and committed deliveries and rebuilds the active score on restart. Both paths persist before broadcasting.

### Supabase and Render

The backend expects an existing V2 database. This checkout contains no schema migration. The database needs `demo` rows in `seq_counters` and `simulator_leases`, plus `match_cycles`, `deliveries` and `over_summaries`. See the [storage model](ARCHITECTURE.md#data-model) for the fields and relationships.

Use the Supabase session pooler on port 5432 with a URL-encoded password and no query parameters. Supply the [Supabase root CA](https://supabase.com/docs/guides/database/psql) in `DATABASE_CA_PEM`. The server verifies TLS certificates.

Set Render to Node 24, `HOST=0.0.0.0`, the assigned `PORT` and health check path `/api/health`. Use the repository root as the working directory.

| Render setting | Command |
| --- | --- |
| Build | `npm --prefix packages/backend ci --include=dev && npm --prefix packages/backend run build` |
| Start | `npm --prefix packages/backend start` |

### Backend verification

From `packages/backend`, build before testing so the binary test runs the current code.

```sh
npm run typecheck
npm run build
npm test
```

The suite checks HTTP contracts, ordered replay, JSON restart recovery, two-client reconnect, local fan-out to 50 clients and delivery cadence. The binary test inherits the process environment. Run it with `DATABASE_URL` unset and outside production mode to use temporary local files.

[PR #16](https://github.com/omsrivastava512/superover/pull/16) reports 14 passing backend tests at `93e4a42` and a separate in-memory PGlite exercise covering rollback, restart and replay. The later `e678868` revision adds HEAD health coverage. The reported Render startup at `93e4a42` reached PostgreSQL and failed authentication (`28P01`). Hosted startup, continuous delivery, replay and the 50-client latency target still need verification.

## Feature status

| Area | Status |
| --- | --- |
| Scoring and replay | The pure domain implements five-over innings, weighted delivery proposals, immutable scoring, closure facts, and deterministic replay of credited history. Historical IPL calibration uses a finalized 50/50 blend of opening overs 1–5 and death overs 16–20 (see `data/krikbuzz_5over_probabilities_final.json`). |
| Scoreboard and reconnect | Live shows the current over, innings history and delivery animations. In a chase, it derives the target and required run rate from the available innings history. Totals reset at innings and match boundaries. Reconnect resumes from the last applied sequence. |
| Fan features | Live signup and login use the backend. Live predictions are unavailable. Demo uses fixtures for sign-in, predictions and the leaderboard. Chat and Ask the Match use local UI or fixtures. Demo commentary is scripted. |
| Backend | HTTP and WebSocket feed, local JSON persistence, Supabase V2 persistence, restart recovery and looping simulator are implemented. |
| Backend auth | Supabase signup, login, bearer verification and `requireAuth` / `requireAdmin` guards are implemented and offline-verified with a fake provider. Live synthetic signup, role changes and revocation checks are pending. |
| Remaining integration | Admin simulation, prediction settlement, chat moderation, AI provider integration and deployed verification remain follow-on work. |

See [Architecture](ARCHITECTURE.md) for data flow and trade-offs, and the [cricket-domain contract](packages/cricket-domain/CONTRACT.md) for module interfaces and supported deliveries.

## AI assistance

Codex helped validate and fix the WP4 review findings, add regression checks, and prepare this documentation. Cursor Bugbot supplied review findings. The run-rate rounding finding was closed after checking it against the approved truncation decision. [WP4 review and verification](https://github.com/omsrivastava512/superover/pull/4)

Codex added and tested the demo prediction confirmation and restored the button-based fixture controls. Verification covered both prediction outcomes, mobile and desktop layouts, and the live route's existing behavior.

Antigravity assisted with the original backend core implementation; Claude reviewed the historical local implementation. ChatGPT inspected PR #10 and updated this README against its current source and configuration. This documentation update did not rerun the backend test suite.

Codex added V2 persistence and verified rollback, restart, replay and local fan-out.

Codex compared PRs #10 and #16 with the backend and web source, checked the live reducer against HTTP snapshot totals and updated the setup, feature status and architecture documentation.
