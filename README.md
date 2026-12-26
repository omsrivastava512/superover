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

### Live deployment configuration

Set the following public Vite build-time variables in `packages/web/.env.local` for local overrides or in the deployment build environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Development: `http://localhost:5198`; production: frontend origin | HTTP(S) backend base URL, also used to derive the WebSocket URL. |
| `VITE_MATCH_ID` | `demo` | Match identifier served by the backend. |

For production, either configure an HTTPS backend URL or proxy `/api` and `/ws` (including WebSocket upgrades) to the backend on the frontend origin. A separately hosted backend must permit the frontend origin for HTTP CORS and WebSocket connections. Rebuild the frontend after changing these variables; they are public, not secrets. `/demo` does not require them. The configuration does not provision or deploy a backend.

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

## Feature status

| Area | Status |
| --- | --- |
| Scoring and replay | The pure domain implements five-over innings, weighted delivery proposals, immutable scoring, closure facts, and deterministic replay of credited history. |
| Scoreboard and reconnect | The live match centre loads a snapshot over HTTP, streams deliveries over WebSocket, and preserves the last confirmed score during reconnect. The fixture demo runs at `/demo`. |
| Fan features | Sign-in, predictions, leaderboard, chat, commentary, and Ask the Match use browser fixtures or scripted responses. |
| Backend and deployment | Server-side authentication, persistence, the always-running scheduler, live settlement, moderation/provider integration, and deployed operation remain follow-on work. |

See [Architecture](ARCHITECTURE.md) for data flow and trade-offs, and the [cricket-domain contract](packages/cricket-domain/CONTRACT.md) for module interfaces and supported deliveries.

## AI assistance

Codex helped validate and fix the WP4 review findings, add regression checks, and prepare this documentation. Cursor Bugbot supplied review findings. The run-rate rounding finding was closed after checking it against the approved truncation decision. [WP4 review and verification](https://github.com/omsrivastava512/superover/pull/4)

Codex added and tested the demo prediction confirmation and restored the button-based fixture controls. Verification covered both prediction outcomes, mobile and desktop layouts, and the live route's existing behavior.
