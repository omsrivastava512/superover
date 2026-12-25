# @krikbuzz/web — scoreboard + live feed (frontend slice 01)

First frontend slice of Krikbuzz Live: one mobile-first demo match screen.
Scoreboard above the ordered ball feed on mobile; side by side on desktop
(≥768px). React + TypeScript (Vite), semantic TSX + CSS, no UI library.

This slice is **fixture-only**: all match data is a local deterministic
fixture (`src/fixtures.ts`). Real HTTP (`GET /api/matches`) and WebSocket
(`/ws?matchId=demo&since=<seq>`) hookup are deferred to the backend slice,
and the slice deliberately does not import `packages/cricket-domain`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | install from the committed lockfile |
| `npm run typecheck` | strict tsc (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes) — passes clean |
| `npm test` | Vitest — 9 files, 87 tests |
| `npm run build` | production build |
| `npm run dev` | dev server pinned to 127.0.0.1 |

On this machine `npm.cmd` is the working command (Windows).

## Scenarios and screenshots

`?scenario=` URL switch renders each state deterministically
(`src/fixtures.ts → parseScenario`): `live` (default, interactive
timeline), `loading`, `empty`, `snapshot-12`, `reconnecting`,
`connected`, `error`. Dev-only browser-capture evidence lives in
`screenshots/<width>-<scenario>.png` at 320/390/1280 CSS px (dev-only
evidence, not contract-test evidence; no capture dependency is installed).

## Behavior summary (what the fixture exercises)

- **Snapshot** applies score, feed and cursor together; `lastSeq` 0 is the
  empty state (feed message + run rate unavailable at zero legal balls).
- **Ball frame** = `{ "type": "ball", "seq": n, … }`; `seq <= lastAppliedCursor`
  is ignored (duplicate and stale suppression). Out-of-order frames are
  buffered and drained contiguously when the gap fills.
- **Reconnect** retries from the applied cursor at 0.5s/1s/2s/4s capped
  5s with seeded jitter; the browser online event triggers a prompt
  reconnect; the last confirmed score is held with a Reconnecting label.
- **Scoring display**: a wide adds a run without advancing the
  legal-ball count or the over index; run rate = runs ÷ (legalBalls/6)
  — the true fraction, never the decimal overs; unavailable at zero
  legal balls.
- **First-load failure** shows a Retry button. A *live* disconnect's
  recovery failure is undefined by the approved reconnect rules: retries
  continue at the 5s cap, so no terminal failure state is rendered.

## What's next

- **Real transport is a follow-on slice.** The `MatchTransport`
  boundary (HTTP snapshot + WebSocket ball stream, `since` cursor) is
  designed so the real backend can be wired in behind the same
  interface without touching presentation components. Until then this
  slice runs on its local deterministic fixture.
- **What this slice does not verify:** two isolated real browser
  contexts reconnecting against a live server, and the 50-client
  within-1-second delivery check. The two-client *replay logic*
  (ordering, duplicate suppression, convergence) is proven by the
  in-process connection tests; the rest requires the backend.
