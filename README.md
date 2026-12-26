# SuperOver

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

> Status (`web/scoreboard-live-feed` at `f897d3f`): `/` (`LiveSurface`) connects to `live-transport.ts` (`GET /api/matches/:id/balls?since=0` and `WS /ws?matchId=<id>&since=<cursor>`) with commentary disabled (`disableCommentary={true}`), while `/demo` (`DemoSurface`) is a lazy-loaded fixture sandbox. Auth, predictions submission/settlement, leaderboard, chat, and Ask panels are currently local UI/fixtures on this branch with no live backend APIs wired yet.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the frontend data-flow diagram, data model, module invariants, trade-offs, and the three walkthrough deep-dives (reconnect replay, AI grounding, and 100k-fan bottlenecks).

### Frontend setup & verification (`packages/web`)

```powershell
cd packages/web
npm.cmd ci
npm.cmd run dev        # Vite dev server on 127.0.0.1
npm.cmd run typecheck  # tsc --noEmit -p tsconfig.json
npm.cmd test           # Vitest (16 files, 167 tests)
npm.cmd run build      # production build
```

`.env.example`, disposable demo test logins, and the live deployment link will be added once backend integration and hosting land on the main integration branch.

### Frontend (`packages/web`) feature status

| Area | Commit(s) | Status on this branch | Notes |
| --- | --- | --- | --- |
| Route split (`/` vs `/demo`) | `168406f` | Implemented (jsdom-tested) | `LiveSurface` on `/`; lazy `DemoSurface` on `/demo`. |
| Redline 3-layer tokens & CSS fixes (Pass 1) | `2abb12e` | Landed & audited | Dark/light L1/L2/L3 tokens, `0` cycles, `0` undefined vars, WCAG AA hero/state/delta/muted contrast, `.skeleton` shimmer, `.live-feed`, `vitest.config.ts` `.css?raw` scanning fix. |
| Screenshot cleanup | `063711c` | Landed | Removed stale pre-redesign viewport screenshots. |
| Scoreboard metrics & prediction target-over fixes (Pass 2) | `1f0d3ca` | Landed & tested | Pure `scoreboard-metrics.ts`, exact integer ceiling projection, `* 6` run-rate math, `getNextTargetOver(legalBalls, wickets)` upcoming-over calculation, all-out and closed-state guards. |
| SuperOver rename | `f897d3f` | Landed | Renamed package, UI branding, `superover-theme` storage key, and fixture domains to `SuperOver`. |
| Desktop match-centre layout (Pass 3) | `d062ebc` | Landed & tested (pending owner visual review) | Shared `useMatchCentreLayout` hook drives desktop sidebar (`>= 900px`) with persistent `PredictionsPanel` (`<aside>` landmark, `role="complementary"`) and 3-tab row (`feed`/`chat`/`ask`); mobile keeps all 4 tabs with tabbed panel. Container-scoped sidebar CSS overrides fit predictions at `280px`. Removed `aria-live="polite"` from `PredictionsPanel` feedback nodes so `ConnectionBadge` stays the polite live region. 11 layout tests, 16 files / 167 tests total. |
| Live score & WS replay | `168406f`+ | Wired to `live-transport.ts` | Derives current-innings snapshot from `GET .../balls?since=0` and reconnects with `?since=<cursor>`; `innings` defaults to `1` until backend supplies `innings`/`target`/`battingTeam`. |
| Auth, Leaderboard, Chat, Ask, Commentary | Prior slices | Fixture/UI preview only | Scripted locally on this branch; commentary disabled on `/` (`disableCommentary={true}`). |

### Key shipped limitations

- Opening-over prediction behavior (`getNextTargetOver(0)` returning `2`), unwired Innings 2 chase helpers (`"Unavailable"` placeholders until backend supplies `target`/`battingTeam`), pre-existing extra `aria-live` regions outside `ConnectionBadge`, and jsdom/fixture verification scope are documented in [ARCHITECTURE.md §5](ARCHITECTURE.md#5-known-limitations-on-this-branch).

### AI usage log (`packages/web`)

- **Pass 1 (`2abb12e` — Redline token normalization):** Assisted review caught 5 self-referencing CSS cycles, 18 deleted legacy tokens, unreadable light-mode hero contrast, low state/delta/muted contrast, flattened `.skeleton` shimmer, deleted `.live-feed` rule, 16 em dashes masked by Vitest `.css?raw` stubbing, and log inaccuracies. Findings were validated and fixed (`vitest.config.ts`, `copy.test.tsx`, `styles.css`, `ai.css`, `NORMALIZATION_LOG.md`).
- **Pass 2 (`1f0d3ca` — metrics & predictions):** Assisted review caught a 5× run-rate multiplier bug (`* 30` vs `* 6`), an off-by-one target over (`Math.floor(balls / 6) + 1` vs `+ 2`) plus inverted/masked tests, an IEEE-754 `Math.ceil` rounding error, missing finite/all-out guards, closed-state badge/prompt/`Over -` leaks, and `"1.0 overs"` grammar. Findings were validated; fixes applied, tests updated, verified (`typecheck`, `15/15` files / `156/156` tests, `build`, `BigInt` sweep with `0` mismatches), documented, committed, and pushed.
- **SuperOver rename (`f897d3f`):** Renamed `@krikbuzz/web` / `Krikbuzz Live` references across `packages/web/` to `@superover/web` / `SuperOver` and updated matching tests.
- **Pass 3 (`d062ebc` — desktop layout & review findings):** Accessibility review identified 8 concrete findings including JSX remount-on-resize, misplaced `aria-live` regions in `PredictionsPanel`, sidebar CSS overflowing its grid column, missing `matchMedia` legacy fallback, unstable ARIA IDs, and mobile-tab keyboard nav scope. Findings were validated and fixed (`useMatchCentreLayout.ts`, `LiveSurface.tsx`, `DemoSurface.tsx`, `styles.css`, `PredictionsPanel.tsx`, `layout.test.tsx`). Verified: `typecheck` exit `0`, `16/16` test files / `167/167` tests, `build` exit `0`.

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
