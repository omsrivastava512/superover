# Superover (Krikbuzz Live)

A mobile-first cricket match centre for **AccioJob India AI Open**, Round 2.
Fans will follow a continuously simulated match, catch up after losing their
connection and predict the next over's runs.

## Planned demo

- Continuous, two-innings matches: five overs per innings and 11 players per team,
  targeting a delivery every 2.7 seconds (2.5 if needed for measured compliance).
- Live scorecards, ball-by-ball history and ordered reconnect replay.
- Guest viewing, authenticated fan interactions and server-authorized admin simulation.
- Next-over predictions, actual-run settlement for started overs (including partial
  overs), and a per-match leaderboard.
- Match chat with rate limits and AI moderation; AI commentary and Ask the Match
  using authoritative match facts.

## Cricket domain design

The first implementation workstream is the isolated cricket domain in TypeScript.
A static, historically calibrated weighted generator proposes supported outcomes;
a deterministic, immutable scorer validates them, applies cricket rules and returns
canonical credited deliveries, next state and structured closure facts. Supported
outcomes include ordinary bat runs, wides, no-balls with supported bat runs, and
legal bowled, caught and LBW dismissals. Byes, leg-byes, run-outs, complex extras
and free-hit behavior are deliberately outside the baseline. The design permits
later explicitly approved extensions.

Planned persistence retains accepted history and authoritative state, verifies
their agreement by deterministic replay at completed overs, innings and matches
(including early endings), and on restart. Future production randomness is fresh;
seeded randomness is used for reproducible tests, not historical reconstruction.
Historical IPL calibration will compare the first five overs with whole-innings
data; the final numeric distribution is not yet approved.

## Verification and development status

> Status (`web/scoreboard-live-feed` — Pass 2): `/` (`LiveSurface`) connects to `live-transport.ts` (`GET /api/matches/:id/balls?since=0` and `WS /ws?matchId=<id>&since=<cursor>`) with commentary disabled (`disableCommentary={true}`), while `/demo` (`DemoSurface`) is a lazy-loaded fixture sandbox. Auth, predictions submission/settlement, leaderboard, chat, and Ask panels are currently local UI/fixtures on this branch with no live backend APIs wired yet.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the `packages/web` data-flow diagram, metric/prediction invariants, design trade-offs, and known open flags.

### Frontend (`packages/web`) feature status

| Area | Status on this branch | Notes |
| --- | --- | --- |
| Route split (`/` vs `/demo`) | Implemented (jsdom-tested) | `LiveSurface` on `/`; lazy `DemoSurface` on `/demo`. |
| Live score & WS replay | Wired to `live-transport.ts` | Derives current-innings snapshot from `GET .../balls?since=0` and reconnects from last cursor; `innings` is hardcoded to `1` until backend supplies `innings`/`target`/`battingTeam`. |
| Scoreboard metrics (`scoreboard-metrics.ts`) | Implemented & unit-tested | Exact integer ceiling for projected total, `* 6` run-rate math (delegating current RR to `reducer.computeRunRate`), finite/non-negative guards, singular `"1.0 over"` grammar. Innings 2 chase helpers remain unwired until transport provides `target`/`battingTeam`. |
| Next-over predictions UI (`PredictionsPanel.tsx`) | Implemented (fixture submission) | Reuses `getNextTargetOver(legalBalls, wickets)` (`Math.floor(balls / 6) + 2` per `D06`/`D07`); closes cleanly on Over 5 (`24..29` balls), `30` balls, `10` wickets, or invalid inputs. No fake countdown timer. |
| Auth, Leaderboard, Chat, Ask, Commentary | Fixture/UI preview only | Scripted locally on this branch; commentary is disabled on `/` (`disableCommentary={true}`). |

### Known flags & limitations (walkthrough checklist)

- **`P03` (OPEN) — Opening-over prediction window:** `getNextTargetOver(0)` returns `2` (upcoming over during Over 1) rather than assuming Over 1 is open before ball `0.1`. Once `P03` is decided, only `getNextTargetOver` needs updating.
- **Innings 2 chase display:** `Scoreboard` renders `"Unavailable"` placeholders when `innings === 2` has no `target`/`battingTeam` rather than fabricating live chase numbers. `computeCurrentRunRate`, `computeRequiredRunRate`, and `formatChaseStatement` are implemented and tested for when those fields arrive.
- **`B05` live-region scoping (pre-existing):** `ConnectionBadge` is the intended single `aria-live="polite"` status region, but pre-existing live-region attributes remain in `AskPanel`, `AuthView`, `ChatPanel`, and `PredictionsPanel`. Tracked for a separate accessibility pass.
- **Verification scope:** All `156` passing Vitest tests run in jsdom against fixtures/mocks — they verify logic and DOM semantics, not live backend WebSockets, browser layout, or CSS contrast.
- **Pass 1 CSS/tokens:** Design-token and contrast normalization (`styles.css`) is tracked separately from Pass 2.

### AI usage log (`packages/web` — Pass 2)

- AI-assisted review audited Pass 1/Pass 2 and caught: a 5× run-rate multiplier bug (`* 30` instead of `* 6`), an off-by-one target-over bug (`Math.floor(balls / 6) + 1` showing the in-progress/locked over instead of the upcoming over) plus inverted/masked test assertions, an IEEE-754 `Math.ceil` rounding bug in `computeProjectedTotal`, missing `Number.isFinite`/all-out guards, closed-state badge/prompt/`Over -` leaks, and `"1.0 overs"` plural grammar.
- AI-assisted fixes updated `scoreboard-metrics.ts`, `Scoreboard.tsx`, `PredictionsPanel.tsx`, `DemoSurface.tsx`, `LiveSurface.tsx`, and their unit/integration tests, then verified via `npm.cmd run typecheck` (exit `0`), `npm.cmd test` (`15/15` files, `156/156` tests passed), `npm.cmd run build` (exit `0`), and an exhaustive `BigInt` ceiling sweep (`runs 0..200, balls 1..30`, `0` mismatches).

Planning and decision consolidation are complete for the isolated-domain policy
checkpoint. Exact shared domain interfaces and work packages continue separately;
backend, storage, scheduler, API, prediction points, AI/provider and
deployment choices still have separately scoped outstanding work.

The planned verification combines example-based, invariant-based and seeded
randomized simulation tests (strict TypeScript, Node.js and Vitest for isolated
domain tests). Independent verification follows the implementation against the
approved requirements, with remediation and reruns as needed. HTTP/WebSocket
contract testing is planned separately when the service is ready.

## Working references

- [Round 2 requirements](requirements/ROUND_2_STEP_2_REQUIREMENTS.md)
- [Decision registry](requirements/ROUND_2_DECISION_REGISTRY.md) — authoritative
  private planning record, including approved and open decisions.
- [Invariant catalogue](requirements/KRIKBUZZ_LIVE_INVARIANT_CATALOG.md) —
  subordinate verification reference; coverage candidates, not passing test evidence.
- [Agent guidance](AGENTS.md) and [implementation agent guidance](CLAUDE.md).

This is a private development repository. Review working documents and the entire
Git history before any public release; remove private planning records and
credentials from public materials. Setup, architecture documentation, environment
examples and deployment links will be added when the corresponding work is ready.
