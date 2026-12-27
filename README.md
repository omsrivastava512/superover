# SuperOver

SuperOver is a mobile-first cricket match centre for the AccioJob India AI Open Round 2. The project includes an isolated cricket scoring engine, a live match centre, and a browser demo.

## Run locally

Use Node.js 24 or later and npm. Run each command block from the repository root.

**Web app**

```sh
cd packages/web
npm ci
npm run dev
```

Open `/demo` at the local URL printed by Vite to use deterministic fixtures without credentials or environment variables. The live match centre at `/` requires a compatible backend.

To try a prediction, open **Sign in**, expand **Demo tools · Auth** below the form, and select **Use Ananya**. Sign in, return to the match, and pick a range in Predict. Select **Submit prediction**, then **Confirm prediction**. Use **Simulate over already started** in the prediction tools to exercise the rejection. Chat and Ask each have their own fixture controls.

**Live backend**

```sh
npm --prefix packages/backend ci --include=dev
npm --prefix packages/backend run build
npm --prefix packages/backend test
npm --prefix packages/backend start
```

The local server defaults to `127.0.0.1:5198` with a JSON store under `packages/backend/data`. For Postgres, set the server-only `DATABASE_URL` from [the environment example](packages/backend/.env.example) in the process environment. Use the Supabase session pooler on port 5432 with an encoded password and no query parameters. The backend verifies TLS. The V2 schema needs the `demo` counter and lease seeds, match cycles, deliveries and over summaries. The server rebuilds the score by replaying the active match on startup.

Render runs the same build and start commands from the repository root using Node 24, `HOST=0.0.0.0`, its assigned `PORT`, and `/api/health`. Production requires Postgres. The public feed uses `GET /api/matches`, `GET /api/matches/demo/balls?since=0` and `/ws?matchId=demo&since=0`. Reconnect with the last applied sequence. The web client accepts the backend URL through its `api` query parameter.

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

## Feature status

| Area | Status |
| --- | --- |
| Scoring and replay | The pure domain implements five-over innings, weighted delivery proposals, immutable scoring, closure facts, and deterministic replay of credited history. Historical IPL calibration uses a finalized 50/50 blend of opening overs 1–5 and death overs 16–20 (see `data/krikbuzz_5over_probabilities_final.json`). |
| Scoreboard and reconnect | The live match centre loads a snapshot over HTTP, streams deliveries over WebSocket, and preserves the last confirmed score during reconnect. The fixture demo runs at `/demo`. |
| Fan features | Sign-in, predictions, leaderboard, chat, commentary, and Ask the Match use browser fixtures or scripted responses. |
| Backend and deployment | The simulator runs independently of viewers and persists the feed in Postgres when configured. The live backend serves health, matches, delivery history and ordered WebSocket replay. Server-side authentication, live settlement and moderation/provider integration are separate work. |

See [Architecture](ARCHITECTURE.md) for data flow and trade-offs, and the [cricket-domain contract](packages/cricket-domain/CONTRACT.md) for module interfaces and supported deliveries.

## AI assistance

Codex helped validate and fix the WP4 review findings, add regression checks, and prepare this documentation. Cursor Bugbot supplied review findings. The run-rate rounding finding was closed after checking it against the approved truncation decision. [WP4 review and verification](https://github.com/omsrivastava512/superover/pull/4)

Codex added and tested the demo prediction confirmation and restored the button-based fixture controls. Verification covered both prediction outcomes, mobile and desktop layouts, and the live route's existing behavior.

Codex reconciled the live backend with the web branch, added Postgres persistence and checked rollback, restart, replay and local fan-out. The owner reviews the transaction and deployment evidence.
