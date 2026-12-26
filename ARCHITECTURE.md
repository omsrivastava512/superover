# SuperOver — Frontend Architecture (`packages/web`)

This document describes the committed frontend architecture for **SuperOver** (`@superover/web`) on branch `web/scoreboard-live-feed` (code at `d062ebc`). It documents **only what is implemented on this branch**; backend services, auth providers, durable persistence, and deployment live in separate workstreams.

## 1. System Overview & Data Flow

```mermaid
flowchart LR
  Router["router.ts (/ vs /demo)"] --> Live["LiveSurface.tsx (/)"]
  Router --> Demo["DemoSurface.tsx (lazy /demo)"]

  Live --> LiveTx["live-transport.ts (GET balls + WS /ws)"]
  Demo --> FixTx["fixtures.ts (scripted timeline)"]

  LiveTx --> Conn["connection.ts (reconnect & cursor replay)"]
  FixTx --> Conn

  Conn --> Reducer["reducer.ts (immutable state + RR)"]
  Reducer --> Metrics["scoreboard-metrics.ts (pure helpers)"]
  Layout["useMatchCentreLayout.ts (>= 900px)"] --> Live
  Layout --> Demo

  Reducer --> Score["Scoreboard.tsx"]
  Metrics --> Score
  Reducer --> Feed["BallFeed.tsx"]
  Metrics --> Pred["PredictionsPanel.tsx"]
  Styles["styles.css (Redline L1/L2/L3 tokens)"] -.-> Score
  Styles -.-> Feed
  Styles -.-> Pred
```

### Routes & surfaces
- **`/` (`LiveSurface.tsx`):** Connects through `live-transport.ts` to `GET /api/matches/:id/balls?since=0` and `WS /ws?matchId=<id>&since=<cursor>`. Passes `disableCommentary={true}` to `BallFeed` so no scripted commentary appears on the live route.
- **`/demo` (`DemoSurface.tsx`):** Lazy-loaded fixture sandbox backed by `fixtures.ts` (`SNAPSHOT_SEQ_12`: `10/1`, `8` legal balls / `1.2` overs) with interactive demo timeline controls and scripted commentary.
- **Shared components & theming:** Both routes share `Scoreboard`, `BallFeed`, `PredictionsPanel`, `ChatPanel`, `AskPanel`, `AuthView`, and `ConnectionBadge`. Dark theme is default (`data-theme="dark"`); light mode toggles via `localStorage` (`superover-theme`) or `?theme=dark|light`.

## 2. Data Model (Client State)

All live scoreboard state is modeled in [`packages/web/src/types.ts`](packages/web/src/types.ts) as immutable TypeScript interfaces:

| Type / Field | Shape & Values | Role & Invariants |
| --- | --- | --- |
| `LoadStatus` | `'loading' \| 'ready' \| 'error'` | Tracks initial snapshot fetch only; stays `'ready'` during subsequent WebSocket disconnects. |
| `ConnectionStatus` | `'disconnected' \| 'connecting' \| 'connected' \| 'reconnecting'` | Drives `ConnectionBadge` status without clearing the last confirmed score. |
| `DeliveryType` | `'legal' \| 'wide' \| 'no-ball'` | Only `'legal'` deliveries advance `legalBalls`; extras add runs with `wicketDelta: 0`. |
| `BallRow` | `{ seq, deliveryType, runsDelta, wicketDelta: 0 \| 1, label, overLabel? }` | Stored feed row displayed by `BallFeed`. `overLabel` is optional on live frames. |
| `BallFrame` | `{ type: 'ball', ...BallRow }` | Wire WebSocket delivery message; strictly validated at the boundary (`isBallFrame` / `isValidBallFrame`). |
| `MatchSnapshot` | `{ matchId, innings, runs, wickets, legalBalls, lastSeq, balls: BallRow[] }` | Atomic starting point loaded before opening the WebSocket (`balls` sorted ascending by `seq`, capped to last 20 rows). |
| `ScoreboardState` | `{ loadStatus, connectionStatus, hasSnapshot, matchId, innings, runs, wickets, legalBalls, lastAppliedCursor, pendingFrames, balls, errorMessage }` | Single authoritative UI state tree produced by `scoreboardReducer`. |
| `lastAppliedCursor` | `number` (`>= 0`) | Highest contiguous `seq` applied to `runs`, `wickets`, `legalBalls`, and `balls`. Passed as `?since=<cursor>` on every WebSocket reconnect. |
| `pendingFrames` | `Readonly<Record<number, BallFrame>>` | Out-of-order buffer holding future frames (`seq > lastAppliedCursor + 1`) until the gap closes, then drained contiguously. |

**Backend entities (separate workstream, not on this branch):** persistent users, balls log, predictions, leaderboard rows, and chat messages are modeled and stored in the backend service rather than inside `@superover/web`.

## 3. Core Module Internals

### `connection.ts` — Reconnect loop & stale-socket protection
- `createMatchConnection` coordinates snapshot loading (`start()`), first-load retry (`retry()`), WebSocket lifecycle, and subscriber notifications behind the `MatchTransport` interface.
- `createSeededRng` provides a deterministic Mulberry32 PRNG so jitter is reproducible in tests.
- `computeBackoffDelayMs` backs off exponentially (`500 ms`, `1000 ms`, `2000 ms`, `4000 ms`, capped at `5000 ms`) with bounded `0.85x..1.15x` jitter strictly capped at `5000 ms`.
- Subscribes to `onlineEvents` so regaining network triggers an immediate reconnect when waiting in `'reconnecting'`.
- Uses monotonically incrementing `sessionToken` and `currentSocketToken` guards so callbacks from disposed or superseded sockets are silently ignored.

### `reducer.ts` — Ordered replay, buffering & canonical run rate
- Validates every incoming `MatchSnapshot` and `BallFrame` at runtime (integer `seq >= 1`, valid `deliveryType`, `wicketDelta` `0 | 1`, no wicket on wides/no-balls, `wickets <= 10`).
- `SNAPSHOT_LOADED` deduplicates rows by `seq`, sorts ascending, retains the last `MAX_BALL_ROWS = 20` rows, resets `pendingFrames` to `{}`, and sets `lastAppliedCursor = snapshot.lastSeq`.
- `BALL_RECEIVED` enforces:
  - Ignore stale/duplicate frames (`frame.seq <= lastAppliedCursor`).
  - Buffer out-of-order frames (`frame.seq > lastAppliedCursor + 1`) in `pendingFrames` without mutating score counters.
  - On the next contiguous frame (`frame.seq === lastAppliedCursor + 1`), apply it and drain any consecutive buffered entries (`cursor + 1`, `cursor + 2`, ...) in a single immutable state update.
- `computeRunRate(runs, legalBalls)` computes `runs / (legalBalls / 6)` (true fraction, never decimal overs); returns `null` for non-finite inputs or `legalBalls <= 0`. `formatRunRate` renders `'Unavailable'` when `null`.

### `live-transport.ts` — Snapshot derivation & WebSocket adapter
- Uses native `fetch` and `WebSocket` (zero extra dependencies).
- `deriveSnapshotFromBalls` fetches `GET /api/matches/:id/balls?since=0`, deduplicates and sorts by `seq`, then slices from the last `0.` `overLabel` marker so derived `runs`, `wickets`, and `legalBalls` represent the current innings across looped matches or restarts.
- `isBallFrame` strictly validates incoming JSON payloads before forwarding to `handlers.onBall`.
- **Current contract limit:** the `balls` response does not yet provide `target`, `battingTeam`, or real `inningsNumber`, so `live-transport.ts` hardcodes `innings: 1`. Innings 2 chase figures are never fabricated.

### `BallFeed.tsx` — Current-over view, live-frame over labels & scroll follow
- `resolveBallsWithOverInfo` supports both explicit per-ball `overLabel` values (fixtures) and live frames where only the opening delivery of an over carries `overLabel`, deriving subsequent `O.B` labels by counting legal deliveries and appending `WD` / `NB` suffixes on extras.
- Filters displayed rows to the latest delivery's over only (`filterCurrentOverBalls`).
- Maintains auto-follow scrolling within `AUTO_FOLLOW_THRESHOLD_PX = 24` px of the bottom so fans scrolling up to inspect an earlier delivery are not yanked down on the next ball.
- `disableCommentary={true}` on `/` ensures live score delivery never waits for or displays scripted commentary.

### `useMatchCentreLayout.ts` — Responsive desktop sidebar layout (`>= 900px`)
- Shared hook used by both `LiveSurface.tsx` and `DemoSurface.tsx`.
- **Desktop (`>= 900px`):** renders a 2-column grid (`minmax(0, 1fr) 280px`, `align-items: start`, `margin-top: 16px`), hides the `Predict` tab (`visibleTabs = ['feed', 'chat', 'ask']`), and pins `PredictionsPanel` inside a sticky `<aside className="match-centre-sidebar" aria-label="Predictions">` with container-scoped sidebar CSS overrides (`styles.css`). Below `1160px`, `.chat-grid` and `.ask-grid` collapse to single-column inside the main pane.
- **Mobile (`< 900px`):** keeps all 4 tabs (`feed`, `predictions`, `chat`, `ask`) in a single-column tabbed panel.
- **Accessibility & resize safety:** uses React `useId()` for stable `aria-controls` / `aria-labelledby` IDs, syncs `matchMedia` on mount with legacy `addListener`/`removeListener` fallback, remaps `effectiveActiveTab` from `'predictions'` back to `'feed'` when crossing to desktop, and keeps a stable wrapper `<div>` (toggling `className` only) so active tab panels (`BallFeed`, `ChatPanel`, `AskPanel`) do not remount across resizes.

### `scoreboard-metrics.ts`, `Scoreboard.tsx` & `PredictionsPanel.tsx`
Pure helpers in `scoreboard-metrics.ts` share 5-over constants (`BALLS_PER_OVER = 6`, `TOTAL_OVERS = 5`, `TOTAL_LEGAL_BALLS = 30`, `ALL_OUT_WICKETS = 10`):

| Helper | Behavior | Key Invariant / Design Choice |
| --- | --- | --- |
| `computeBallsRemaining` | `30 - clampLegalBalls(legalBalls)` | Always in `[0, 30]`; clamps non-finite/negative to `0`. |
| `computeCurrentRunRate` | Finite non-negative guard + `reducer.computeRunRate` | Single source of truth; runs per over (`* 6`), not per innings (`* 30`). |
| `computeProjectedTotal` | Exact integer ceiling `Math.floor((runs * 30 + balls - 1) / balls)` clamped `>= runs` | Eliminates IEEE-754 `Math.ceil((31 / 30) * 30) === 32` off-by-one errors. |
| `computeRequiredRunRate` | `((target - runs) / ballsRemaining) * 6` | Returns `null` when missing, non-finite, negative, complete, or already won. |
| `formatChaseStatement` | Singular `"1.0 over"` at 6 balls remaining, `"run"/"ball"` plurals | Finite/non-negative guards on `target` and `runs`. |
| `getNextTargetOver(legalBalls, wickets?)` | `Math.floor(balls / 6) + 2` capped at `5`, else `null` | Targets the *upcoming* over while the preceding over is underway (e.g. `8` balls / `1.2` overs → Over `3`); returns `null` at `24..29` (Over 5 underway, no Over 6), `30+`, `wickets >= 10`, or invalid inputs. |

- **`Scoreboard.tsx`:** Renders Overs, Run rate, Balls left, and (Innings 1) Projected total. Innings 2 shows `'Unavailable'` placeholders for missing Target/Required RR and omits any empty chase-statement node. Uses `ConnectionBadge` as its sole `role="status"` / `aria-live="polite"` region.
- **`PredictionsPanel.tsx`:** Reuses `getNextTargetOver` and constants directly from `scoreboard-metrics.ts`, receives `legalBalls` and `wickets` from both surfaces, guards `currentOver` fallback against non-finite/`< 1`/`>= 5`, and cleanly closes on completed overs, all-out, final over in progress, or invalid inputs without leaking status badges, stale prompts, or `'Over -'` copy. Polite `aria-live` / `role="status"` attributes were removed from feedback nodes so `ConnectionBadge` remains the polite status region (`role="alert"` stays on rejected submissions).

### Design-token & copy-check architecture (`styles.css`, `vitest.config.ts`, `copy.test.tsx`)
- 3-layer **Redline** token system (`L1` `--p-*` primitives → `L2` semantic tokens → `L3` component tokens) defaulting to dark mode (`#101011` canvas, `#19191B` surface, `#8D2037` ball-red hero, `#C52D48` brand) with light mode (`#F0F0F2` canvas, `#FFFFFF` surface, `#7A1A2E` hero).
- Theme-constant light-on-crimson L3 hero tokens keep both `Scoreboard` and `AuthView`'s `compact-score-bar` readable in light mode; state badges, event tokens, and deltas use `*-ink` variants passing WCAG 2.1 AA (`>= 4.5:1` normal text, `>= 3.0:1` UI/large) across both themes.
- 18 compatibility aliases keep `src/styles/*.css` and the masthead SVG logo resolved without undefined vars or self-referencing cycles (verified `136` tokens per theme, `0` cycles, `0` undefined vars).
- `vitest.config.ts` sets `css: { include: [/[?&]raw(?:&|$)/] }` and `copy.test.tsx` asserts every matched `.css` file is non-empty before scanning for em dashes or forbidden copy (preventing Vitest from silently stubbing `.css?raw` to `""`).

## 4. Walkthrough Deep-Dives & Key Trade-offs

### How a reconnecting fan gets missed balls
1. Initial load fetches `GET /api/matches/:id/balls?since=0` (derived into `MatchSnapshot` with `lastSeq`), rendering the score and setting `lastAppliedCursor`.
2. `createMatchConnection` opens `WS /ws?matchId=<id>&since=<lastAppliedCursor>`.
3. If the socket drops, the UI keeps the last confirmed score visible with a `Reconnecting` status in `ConnectionBadge` (never resets to zero).
4. Reconnect retries follow exponential backoff (`500 ms` → `5000 ms` cap) with bounded jitter (`0.85x..1.15x`), or trigger immediately on the browser `online` event, sending `?since=<lastAppliedCursor>`.
5. On arrival, `scoreboardReducer` drops any duplicate/stale frame (`seq <= lastAppliedCursor`), buffers out-of-order arrivals (`seq > lastAppliedCursor + 1`) in `pendingFrames`, and drains contiguous sequences in order once gaps fill.

### How the system stops the AI from inventing stats
- **Live-feed isolation:** commentary never blocks ball updates, and on `/` (`LiveSurface`) commentary is currently disabled (`disableCommentary={true}`) until live AI commentary is connected.
- **Demo boundary:** on `/demo`, scripted fallback commentary runs asynchronously from ball facts (`BallFeed.tsx` + `CommentaryPanel.tsx`); the "Simulate AI unavailable" toggle verifies fallback text stays intact with no broken/pending state.
- **Grounding contract (backend-owned):** Ask the Match and live commentary must answer strictly from authoritative persisted match data, refusing unanswerable questions instead of fabricating numbers. Live LLM wiring and grounding enforcement reside on the backend branch (not connected on this branch).

### What breaks first at 100,000 fans
1. **Single-instance WebSocket fan-out & memory:** Holding 100k concurrent TCP/WS connections and broadcasting every ball in one process exhausts memory/event-loop/file descriptors first. Mitigation: horizontal WS instances fanned out via Redis pub/sub, binary/compact JSON payloads, and slow-consumer backpressure policies.
2. **Reconnect thundering herd:** If a host restarts or a brief network blip drops 100k fans simultaneously, synchronized retries plus `GET .../balls?since=...` replays hammer the API and DB. Mitigation: bounded jittered backoff (already implemented client-side in `connection.ts`), HTTP caching/CDN or snapshot-plus-delta endpoints, and bounded replay windows.
3. **Database write/read amplification & hot-path LLM calls:** At ~1 ball every 2.7 s, polling or re-reading full match history per reconnecting client spikes read QPS, and triggering per-user LLM calls synchronously breaks the 1-second fan-out budget. Mitigation: generate commentary once per ball asynchronously outside the broadcast path, cache latest match snapshot in memory/Redis, and rate-limit interactive chat/Ask endpoints.

## 5. Known Limitations on This Branch

- **Opening-over window:** `getNextTargetOver(0)` returns `2` (upcoming over during Over 1) rather than assuming Over 1 is open before ball `0.1`. Opening-over rules across innings/match boundaries remain pending product confirmation; once decided, only `getNextTargetOver` needs updating.
- **Innings 2 chase UI:** `computeCurrentRunRate`, `computeRequiredRunRate`, and `formatChaseStatement` are implemented and unit-tested, but `Scoreboard` displays `'Unavailable'` placeholders when `innings === 2` lacks `target`/`battingTeam` rather than fabricating live values.
- **Extra `aria-live` / `role="status"` attributes (pre-existing):** `ConnectionBadge` is intended as the sole polite live region. `PredictionsPanel.tsx` was cleaned up in `d062ebc`; pre-existing live-region attributes still remain in `AskPanel.tsx`, `AuthView.tsx`, and `ChatPanel.tsx` for a separate accessibility pass.
- **Resize caveat on `PredictionsPanel`:** The stable wrapper `<div>` prevents remounting `BallFeed`, `ChatPanel`, and `AskPanel` across the `900px` breakpoint, but `PredictionsPanel` itself moves between the tab panel (mobile) and `<aside>` (desktop), so crossing `900px` resets its local selection state.
- **Backend-coupled features still local/fixture-only:** Auth, predictions submission/settlement, leaderboard, chat, Ask, and commentary are not yet wired to live backend endpoints on this branch. No fake countdown timer is rendered; countdown UI waits for an authoritative server deadline.
- **Verification boundary:** All `16` test files (`167/167` tests) run in jsdom against fixtures/mocks — they verify pure logic, state transitions, layout hook behavior, CSS copy checks, and DOM semantics, **not** visual pixel rendering, real mobile viewports, or live deployed WebSocket performance.
