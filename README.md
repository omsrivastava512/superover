# SuperOver

SuperOver is a mobile-first cricket match centre for the AccioJob India AI Open Round 2. The merged code includes an isolated cricket scoring engine and a browser demo.

## Run locally

Use Node.js 24 or later and npm. Run each command block from the repository root.

**Browser demo**

```sh
cd packages/web
npm ci
npm run dev
```

Open the local URL printed by Vite. The default demo uses deterministic fixtures and needs no credentials or environment variables. The opt-in live client requires a compatible server, which this revision does not ship.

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

The domain verification report records the [213 passing tests on the merged WP4 revision](packages/cricket-domain/VERIFICATION_REPORT.md), including 1,000 seeded matches with replay and invariant checks. On that same revision, the web package passed 104 tests, type checking, and the build. Run those checks from `packages/web` with `npm test`, `npm run typecheck`, and `npm run build`.

## Feature status

| Area | Status on the merged code |
| --- | --- |
| Scoring and replay | The pure domain implements five-over innings, weighted delivery proposals, immutable scoring, closure facts, and deterministic replay of credited history. Historical IPL calibration uses a finalized 50/50 blend of opening overs 1–5 and death overs 16–20 (see `data/krikbuzz_5over_probabilities_final.json`). |
| Scoreboard and reconnect | The browser demo shows the scorecard and delivery feed, preserves the last confirmed score during reconnect, and handles duplicate or out-of-order frames. An opt-in HTTP/WebSocket client is available for integration. |
| Fan features | Sign-in, predictions, leaderboard, chat, commentary, and Ask the Match use browser fixtures or scripted responses. |
| Backend and deployment | Server-side authentication, persistence, the always-running scheduler, live settlement, moderation/provider integration, and deployed operation remain follow-on work. |

See [Architecture](ARCHITECTURE.md) for data flow and trade-offs, and the [cricket-domain contract](packages/cricket-domain/CONTRACT.md) for module interfaces and supported deliveries.

## AI assistance

Codex helped validate and fix the WP4 review findings, add regression checks, and prepare this documentation. Cursor Bugbot supplied review findings. The run-rate rounding finding was closed after checking it against the approved truncation decision. [WP4 review and verification](https://github.com/omsrivastava512/superover/pull/4)
