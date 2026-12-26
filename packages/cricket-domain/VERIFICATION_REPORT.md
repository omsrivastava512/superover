# Isolated cricket domain verification (WP4)

**Result: 213 package tests passed.** Reverified on merged revision [`f28a74e`](https://github.com/omsrivastava512/superover/commit/f28a74e1f8456101445a9a98e9cc458a9a157d0b), which incorporates [PR #4](https://github.com/omsrivastava512/superover/pull/4) through [`33c7434`](https://github.com/omsrivastava512/superover/commit/33c74349f4fc9c6585a5c564f9e997a43c7c2a31). Environment used Node.js 24.15.0, TypeScript 5.9.3, and Vitest 3.2.7.

## Commands and results

Run from `packages/cricket-domain` with the package dependencies installed.

| Command | Observed result |
| --- | --- |
| `npm test` | 104 passed, 5 files |
| `npm exec -- vitest run --config verification/vitest.config.ts` | 109 passed, 6 files |
| `npm run typecheck` | Passed |
| `npm exec -- tsc --noEmit -p verification/tsconfig.json` | Passed |
| `npm run build` | Passed |

## What was verified

The [independent suite](verification/) covers the K-matrix examples, terminal credit and closure facts, state invariants, immutability, sampling boundaries, and replay integrity. Its reference model compares runs, wickets, batter stats, participants, over position, chase state, and result. The seeded simulation checks those facts during play and verifies replay from the original match configuration.

The simulation ran **1,000 matches**, using seeds **100000–100999** and averaging **62 deliveries**. It recorded **453 wins by wickets**, **528 wins by runs**, and **19 ties**. The first innings reached the over limit in all 1,000 matches. Second innings ended in 453 successful chases, 2 all-outs, and 545 over limits. Deterministic cases cover first-innings all-out. These results describe the fixed test table.

| Finding | Current behavior |
| --- | --- |
| Zero-weight buckets and weight-total overflow | Leading and trailing zero-weight outcomes remain unsampleable. Non-finite totals are rejected even when individual weights are finite. |
| Non-canonical credited history | Replay rejects inconsistent credits, including incompatible legality flags and a missing required terminal chase marker. |
| Roster and bowler validation | A five-bowler rotation is enforced. Malformed opponents, bowling orders, and over indices produce validation errors on the covered paths. |
| Terminal over and strike state | A full closing over is distinguished from an extra in the next over, including when the last delivery is absent. Odd completed runs swap strike while the credit retains its pre-delivery striker. |
| Run-rate display | The domain truncates to at most two decimals, omits trailing zeros, and returns unavailable before the first legal ball. |
| Missing snapshots and negative legal-ball counts | The invariant checker reports missing or malformed completed-innings snapshots. Scoring rejects an invalid legal-ball count before looking up the bowler and returns the original state. |

## Earlier evidence and limits

The [earlier reissued report](https://github.com/omsrivastava512/superover/blob/f28a74e1f8456101445a9a98e9cc458a9a157d0b/packages/cricket-domain/VERIFICATION_REPORT.md) recorded 81 passing and 1 failing implementation test, plus 104 passing and 4 failing independent tests. Its open failures involved zero-weight sampling, overflowed weight totals, and a missing terminal chase flag. Those failures are historical and the merged revision passed their regressions.

The checked-in decision registry still carries older wording for K17 and S04. The tests exercise the merged scorer's strike behavior and the run-rate display described in PR #4. The suite covers the package only. Backend persistence, browser-to-server reconnect, deployed behavior, and 50-client delivery timing require separate integration evidence.
