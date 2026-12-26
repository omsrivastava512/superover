# Krikbuzz Live — Architecture & Walkthrough Notes (`packages/web`)

This document describes the currently implemented frontend architecture on branch `web/scoreboard-live-feed` (`packages/web/`), the domain invariants enforced in client code, key trade-offs, and known open flags. It intentionally covers **only what is implemented in this branch**; backend services, auth providers, persistence, and deployment live in separate workstreams.

## 1. Frontend Data Flow

```mermaid
flowchart LR
  Router["router.ts (/ vs /demo)"] --> Live["LiveSurface.tsx (/)"]
  Router --> Demo["DemoSurface.tsx (lazy /demo)"]

  Live --> LiveTx["live-transport.ts (GET balls + WS /ws)"]
  Demo --> FixTx["fixtures.ts (scripted timeline)"]

  LiveTx --> Conn["connection.ts (cursor replay & reconnect)"]
  FixTx --> Conn

  Conn --> Reducer["reducer.ts (immutable state + RR)"]
  Reducer --> Metrics["scoreboard-metrics.ts (pure helpers)"]

  Reducer --> Score["Scoreboard.tsx"]
  Metrics --> Score
  Reducer --> Feed["BallFeed.tsx"]
  Metrics --> Pred["PredictionsPanel.tsx"]
```

### Routes & surfaces
- **`/` (`LiveSurface.tsx`):** Connects via `live-transport.ts` to `GET /api/matches/:id/balls?since=0` and `WS /ws?matchId=<id>&since=<cursor>`. Passes `disableCommentary={true}` to `BallFeed` (no scripted commentary shown on the live route).
- **`/demo` (`DemoSurface.tsx`):** Lazy-loaded fixture sandbox using scripted deliveries (`fixtures.ts`, `SNAPSHOT_SEQ_12` = `10/1`, `8` legal balls / `1.2` overs) and local demo disclosures/controls.
- **Shared components:** Both surfaces render `Scoreboard`, `BallFeed`, `PredictionsPanel`, `ChatPanel`, `AskPanel`, `AuthView`, and `ConnectionBadge`, styled by shared `src/styles.css` and `src/styles/*.css`.
- **Theme:** Dark mode is the default (`data-theme="dark"`), with light mode toggle persisted in `localStorage` and overridable via `?theme=dark|light`.

### Transport limitations on this branch
- `live-transport.ts` derives a `MatchSnapshot` from `GET /api/matches/:id/balls?since=0` by slicing from the last `0.` over marker (keeping current-innings counters valid across loops/restarts).
- The current `balls` response does **not** supply `target`, `battingTeam`, or real `inningsNumber`, so `live-transport.ts` hardcodes `innings: 1`. Innings 2 chase values are therefore never fabricated in the UI.

## 2. Core Modules & Invariants

### `packages/web/src/reducer.ts`
- Single authoritative state machine for `ScoreboardState` (`loading`, `ready`, `error`, connection status, cursor replay, `runs`, `wickets`, `legalBalls`, rolling `balls` window).
- Canonical run-rate calculation: `computeRunRate(runs, legalBalls)` computes `runs / (legalBalls / 6)` and returns `null` for non-finite inputs or `legalBalls <= 0`. `formatRunRate` renders `'Unavailable'` when `null`.

### `packages/web/src/scoreboard-metrics.ts`
Pure, side-effect-free helpers sharing approved 5-over constants (`BALLS_PER_OVER = 6`, `TOTAL_OVERS = 5`, `TOTAL_LEGAL_BALLS = 30`, `ALL_OUT_WICKETS = 10`):

| Function | Formula / Behavior | Why it is written this way |
| --- | --- | --- |
| `computeBallsRemaining(state)` | `30 - clampLegalBalls(state.legalBalls)` | Clamps non-finite/negative to `0` and `> 30` to `30`; never returns negative balls left. |
| `computeCurrentRunRate(state)` | Validates finite non-negative `runs`, delegates to `reducer.computeRunRate` | Avoids duplicating RR math and fixed the earlier Pass 2 bug that multiplied by `30` (runs per innings) instead of `6` (runs per over). |
| `computeProjectedTotal(state)` | `Math.floor((runs * 30 + balls - 1) / balls)` for integer runs, clamped `>= runs` | Exact integer ceiling eliminates IEEE-754 rounding errors such as `Math.ceil((31 / 30) * 30) === 32` (verified against `BigInt` across `runs 0..200, balls 1..30` with `0` mismatches). Returns `null` when `balls === 0` or `runs` is invalid. |
| `computeRequiredRunRate(state, target)` | `((target - runs) / ballsRemaining) * 6` | Multiplies by `BALLS_PER_OVER` (`6`), not `30`. Returns `null` when `target`/`runs` is missing, non-finite, or negative, when `ballsRemaining <= 0`, or when the chase is already won (`runs >= target`). |
| `formatChaseStatement(state, target, battingTeam)` | `"<team> need <r> run(s) off <o> over(s)."` on exact overs, else `"off <b> ball(s)."` | Guards finite/non-negative `target` and `runs`. Uses singular `"1.0 over"` when `ballsRemaining === 6` (not `"1.0 overs"`). |
| `getNextTargetOver(legalBalls, wickets?)` | `Math.floor(balls / 6) + 2` capped at `TOTAL_OVERS` (`5`), else `null` | Under `D06`/`D07`, fans predict the *upcoming* over while the preceding over is underway (e.g. `legalBalls = 8` / `1.2` overs targets Over `3`). Returns `null` when `>= 24` legal balls (Over 5 already underway, no Over 6 per `D01`), `>= 30` (overs complete), `wickets >= 10` (all out), or inputs are non-finite/negative. |

### `packages/web/src/components/Scoreboard.tsx`
- Renders hero score, Overs (`formatOvers`), Run rate (`formatRunRate`), and Balls left (`computeBallsRemaining`).
- Innings 1 also renders Projected total (`computeProjectedTotal`, `'Unavailable'` at `0.0` overs).
- Innings 2 renders `'Unavailable'` for Target and Required RR (consistent with Run rate / Projected total) and omits the chase-statement `<p>` element until real chase fields (`target`, `battingTeam`) are supplied.
- Uses `ConnectionBadge` as its sole `role="status"` / `aria-live="polite"` region.

### `packages/web/src/components/PredictionsPanel.tsx`
- Single source of truth: removes duplicate `deriveTargetOver` and imports `getNextTargetOver`, `ALL_OUT_WICKETS`, `TOTAL_LEGAL_BALLS`, and `TOTAL_OVERS` from `scoreboard-metrics.ts`.
- Receives `legalBalls` and `wickets` from both `LiveSurface` and `DemoSurface` when `hasSnapshot` is true.
- Fallback `currentOver` (used only when `legalBalls` is omitted) rejects non-finite or `< 1` values and returns `null` when `nextOver > TOTAL_OVERS` (never Over `6` or `Over NaN`).
- When `targetOver === null`, the panel cleanly distinguishes:
  - `'Innings complete'` (`legalBalls >= 30` or `wickets >= 10`, with separate copy for all out vs completed overs),
  - `'Final over in progress'` (`legalBalls = 24..29` or `currentOver >= 5`),
  - `'Prediction unavailable'` (non-finite or negative inputs).
- Closed states hide the status badge (`Open` / `Ready to submit`), radio fieldset, action button, rules/lock copy, and stale `open`/`selected` prompts, and never interpolate `'Over -'` into `submitted`/`locked` feedback.

## 3. Known Flags, Trade-offs & Open Items

These items are intentionally documented so every design choice and remaining gap can be defended accurately:

1. **`P03` (OPEN) — `getNextTargetOver(0)` returns `2`:**
   - Before ball `0.1` (`legalBalls = 0`), the UI targets **Over 2**, not Over 1.
   - *Trade-off:* Under `D06`, normal windows open at the start of the preceding over, so Over 2 is safe during Over 1. Over 1's opening window across innings/match boundaries is still open under `P03`; once decided, the change is isolated to `getNextTargetOver`.
2. **Innings 2 helpers are implemented and tested but not yet wired in `Scoreboard.tsx`:**
   - `computeCurrentRunRate`, `computeRequiredRunRate`, and `formatChaseStatement` are ready and unit-tested, while `Scoreboard` shows `'Unavailable'` placeholders if `innings === 2` is rendered directly.
   - *Trade-off:* Avoids fabricating `target`, `requiredRunRate`, or `chaseStatement` while `live-transport.ts` does not receive those fields from the backend.
3. **`B05` — Extra `aria-live="polite"` / `role="status"` regions outside `ConnectionBadge` (pre-existing):**
   - `B05` specifies a single polite status region (`ConnectionBadge`). Pre-existing live-region attributes remain in `AskPanel.tsx`, `AuthView.tsx`, `ChatPanel.tsx`, and `PredictionsPanel.tsx` (not introduced in Pass 2).
   - *Why it matters:* Frequent live updates (~2.7 s cadence) should not interrupt typing or screen-reader narration. Cleanup belongs in a dedicated accessibility pass.
4. **Verification boundary (jsdom/fixtures vs real browser & live backend):**
   - The `156/156` Vitest suite runs in jsdom against scripted fixtures/mocked `fetch` and `WebSocket`. It verifies pure math, state transitions, and DOM semantics, **not** visual rendering, CSS contrast, mobile overflow, or real deployed WebSocket traffic.
5. **Pass 1 CSS / token normalization handled separately:**
   - Pass 2 covers logic, components, and tests only. Visual token/contrast normalization (`styles.css`) is tracked separately.
6. **Backend-coupled features still local/fixture-only on this branch:**
   - Auth (`AuthView`), predictions submission/settlement (`PredictionsPanel`), leaderboard (`LEADERBOARD_FIXTURE_*`), chat (`ChatPanel`), commentary (disabled on `/`, scripted on `/demo`), and Ask (`AskPanel`) are not yet connected to live backend APIs on this branch.
   - No fake prediction countdown timer is rendered; countdown UI waits for an authoritative server deadline.

## 4. Verification Commands (`packages/web`)

```powershell
cd packages/web
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Latest verified Pass 2 run:
- `typecheck`: exit `0`
- `test`: exit `0` — `15` test files, `156` tests passed
- `build`: exit `0` (`dist/assets/index-BUIYQVmZ.css` 53.64 kB, `DemoSurface-YiGAqiUH.js` 16.68 kB, `index-Cv4xnaCk.js` 283.82 kB)
- Exact `BigInt` sweep for `computeProjectedTotal` (`runs 0..200, balls 1..30`, 6,030 pairs): `0` mismatches
- Em-dash scan across the 5 modified Pass 2 source files: `0` hits
