# SuperOver

SuperOver is a mobile-first cricket match centre for the AccioJob India AI Open Round 2. The project includes an isolated cricket scoring engine, a live match simulator and backend, a live match centre, and a browser demo.

## Run locally

Use Node.js 24 or later and npm. Run each command block from the repository root.

**Backend (live feed)**

```sh
cd packages/backend
npm ci
npm run dev
```

The backend listens on `http://127.0.0.1:5198` by default and starts the looping demo automatically. For a compiled run, use `npm run build` followed by `npm start`. Keep this terminal running while starting the web app in another terminal.

| Backend environment variable | Default / purpose |
| --- | --- |
| `HOST` | `127.0.0.1`; listening address |
| `PORT` | `5198`; HTTP and WebSocket port |
| `DATA_DIR` | `packages/backend/data/`; local persistence directory |

**Web app**

```sh
cd packages/web
npm ci
npm run dev
```

Open `/demo` at the local URL printed by Vite to use deterministic fixtures without credentials or environment variables. Open `/` with the backend running to watch the live match. In development the web app defaults to `http://localhost:5198` and match ID `demo`. Optional Vite configuration: `VITE_API_BASE_URL` and `VITE_MATCH_ID`. Production builds default to the page origin when no API URL is configured; cross-origin production hosting requires additional backend CORS configuration (this slice allows localhost origins only).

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
| `GET /api/matches` | Returns the match list, including `demo`. |
| `GET /api/matches/demo/balls?since=0` | Returns persisted ball frames in ascending sequence order; the cursor is exclusive. |
| `WS /ws?matchId=demo&since=0` | Replays persisted frames after the cursor, then streams live deliveries. |

The single-instance JSON store maintains an append-only `balls.ndjson` log and a `state.json` snapshot containing the sequence watermark and active match state. The simulator persists deliveries before broadcasting, reconstructs state on restart and checks replay integrity at checkpoints. The WebSocket hub orders replay and live delivery; the web client deduplicates by sequence and derives its scoreboard from ball history.

History is retained without a retention limit in this slice. Local files are not a shared database or a multi-instance scheduler coordination mechanism. Production durability, bounded history, slow-reader policy and deployed load verification remain outstanding.

### Backend verification

From `packages/backend`, run:

```sh
npm run typecheck
npm test
npm run build
```

The backend suite includes HTTP contracts, ordered replay/live equivalence, restart recovery, two-client reconnect convergence, 50-client local fan-out, and a binary cadence check. These are local checks, not evidence of deployed capacity.

## Feature status

| Area | Status |
| --- | --- |
| Scoring and replay | The pure domain implements five-over innings, weighted delivery proposals, immutable scoring, closure facts, and deterministic replay of credited history. Historical IPL calibration uses a finalized 50/50 blend of opening overs 1–5 and death overs 16–20 (see `data/krikbuzz_5over_probabilities_final.json`). |
| Scoreboard and reconnect | The live match centre loads a snapshot over HTTP, streams deliveries over WebSocket, and preserves the last confirmed score during reconnect. The fixture demo runs at `/demo`. |
| Fan features | Sign-in, predictions, leaderboard, chat, commentary, and Ask the Match use browser fixtures or scripted responses. |
| Backend | HTTP and WebSocket feed, local JSON persistence, restart recovery and looping simulator are implemented. |
| Remaining integration | Server-side authentication, admin simulation, prediction settlement, chat moderation, AI provider integration, shared database persistence and deployed operation remain follow-on work. |

See [Architecture](ARCHITECTURE.md) for data flow and trade-offs, and the [cricket-domain contract](packages/cricket-domain/CONTRACT.md) for module interfaces and supported deliveries.

## AI assistance

Codex helped validate and fix the WP4 review findings, add regression checks, and prepare this documentation. Cursor Bugbot supplied review findings. The run-rate rounding finding was closed after checking it against the approved truncation decision. [WP4 review and verification](https://github.com/omsrivastava512/superover/pull/4)

Codex added and tested the demo prediction confirmation and restored the button-based fixture controls. Verification covered both prediction outcomes, mobile and desktop layouts, and the live route's existing behavior.

Antigravity assisted with the original backend core implementation; Claude reviewed the historical local implementation. ChatGPT inspected PR #10 and updated this README against its current source and configuration. This documentation update did not rerun the backend test suite.
