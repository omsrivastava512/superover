# Isolated cricket domain — verification report (reissued)

**Status:** FAIL (see §Verdict)
**Package:** `packages/cricket-domain`
**Working tree:** branch `cricket-domain-verify` at `d2ae8e2`, plus the Category 1 remediations in this change.
**Environment:** Node v24.15.0, TypeScript 5.9.3, Vitest 3.2.7.
**Date of this reissue:** 26 Dec 2026.

This reissue replaces the earlier WP4 report that declared **CONDITIONAL PASS** and
**"No confirmed scoring-correctness defect."** Those claims were not supported:
the generator can select a zero-weight outcome, `validateWeights` accepts a table
whose total overflows to `Infinity`, and several verification checks were weaker
than the report described. `CONTRACT.md` is a Pass 0 working contract, not an
independent authority above the organizer brief and the decision registry.

---

## 1. Scope and method

Independent tests live under `verification/`:

| File | Purpose |
| --- | --- |
| `examples.test.ts` | Example-based K-matrix, S12/INNI terminals, rejection corpus |
| `invariants.test.ts` | State invariants and immutability |
| `generator.test.ts` | Weight validation and sampling boundaries |
| `simulation.test.ts` | 1,000 seeded matches, reference oracle, replay |
| `replay.test.ts` | Replay reconstruction and corrupted-history integrity |
| `defects.test.ts` | F1 rejection after ASM-17; F2 informational record |
| `reference.ts` | Independent live-innings reducer |
| `helpers.ts` | Fixtures and trace drivers only |

The simulation oracle now compares live `batterStats`, `bowler`, `battingTeam`,
`inningsNumber`, `isChase`, `target`, `completedInnings` length, and `result`,
in addition to the previous innings counters.

## 2. Commands and observed outcomes (this reissue)

Implementation suite:

```
npm run typecheck   # tsc --noEmit -p tsconfig.json  → clean
npm test            # vitest run                     → 5 files, 81 passed, 1 failed
```

The failing implementation test is `test/generator.test.ts` →
`never selects a zero-weight outcome for any valid draw`: at `u=0` a leading
zero-weight bucket is selected (`legal_dot`). That is the generator defect
previously missed by the full-table sweep.

Independent suite:

```
npx tsc --noEmit -p verification/tsconfig.json
npx vitest run --config verification/vitest.config.ts
```

Observed on this working tree: **104 passed, 4 failed** (108 tests). Failures:

1. `validateWeights` accepts finite weights `1e308 + 1e308` whose total is `Infinity`.
2. Leading zero-weight bucket selected at `u=0`.
3. Trailing zero-weight bucket selected near `u=1`.
4. Replay accepts a terminal chase credit that omits `isChaseEnded`.

Seeded-simulation evidence still logged:

```
[WP4 sim] 1000 matches · seeds 100000–100999 · avg 62 deliveries ·
results={"wickets":453,"runs":528,"tie":19} ·
innings1(all_out=0, over_limit=1000) · innings2(chase=453, all_out=2, over_limit=545)
```

Wicket mass on this fixed table is **10/94 ≈ 10.64%** per legal ball
(~**3.19** expected wickets per innings). `P(Bin(30, 10/94) ≥ 10) ≈ 0.000744`.
The previous **5.35% / ~1.6** figures used the wrong denominator (187). First-innings
all-out remains unwitnessed in this 1,000-seed sweep and is covered deterministically
in `examples.test.ts` (K24, INNI-019). These numbers are evidence for this table,
not calibrated acceptance thresholds (S06/S14).

## 3. Coverage notes after Category 1 remediations

| Area | Result |
| --- | --- |
| S02 extra-field / boolean proposal checks (F1 / ASM-17) | Closed: smuggled supported-kind payloads are `invalid_delivery`, state unchanged |
| Innings-1 state carrying a match result (ASM-46) | Closed: `malformed_state` |
| `invariantViolations` missing `batterStats` key (ASM-48) | Closed: reports a violation, does not throw |
| Example corpus K25 title, K34 ball-1 (ASM-36) | Corrected / added |
| Oracle field coverage and cap predicate (ASM-32) | Closed for the live-delivery comparison |
| Replay `isChaseEnded` omission (ASM-37 test now asserts rejection) | **Open:** replay currently accepts the omitted flag |
| Zero-weight sampling and weight-total overflow | **Open:** generator / `validateWeights` still fail the new tests |

K17 vs S03 remains an open registry conflict. Code and both suites follow S03.

## 4. Findings

- **F1 — closed.** Supported-kind payloads with extra fields, and missing or
  non-boolean `qualifyingBoundary`, are rejected as `invalid_delivery`.
- **F2 — informational, unchanged.** Combined wide+no-ball remains
  `unsupported_delivery` because Option A has no such kind.
- **Generator sampling (open).** Zero-weight outcomes can be selected at the
  leading and trailing edges. CONTRACT item 8's "never selected" claim is false
  on this revision.
- **Weight overflow (open).** `validateWeights` does not reject a non-finite total.
- **Replay flag omission (open).** `applyCredited` checks `isChaseEnded` only when
  the field is present, so omitting it on a terminal chase credit is accepted.

## 5. Residual risks

- K17 / S03 matrix annotation still disagrees with the resolved S03 strike rule.
- Terminal ball-30 over index still wraps to a phantom sixth over; invariant
  `currentOverIndex === floor(legalBalls/6)` currently agrees with that wrap.
- Open registry items (D05/D08 and later workstreams) remain out of this package.

## 6. Verdict

**Verdict: FAIL.** Category 1 scoring-boundary and documentation defects in this
pass are closed, and the 1,000-match live oracle still agrees on the fields it
now checks. The suite is not green: generator zero-weight selection, weight-total
overflow, and omitted `isChaseEnded` on replay remain confirmed failures. Do not
treat this package as independently verified until those failures are remediated
and both suites are re-run.
