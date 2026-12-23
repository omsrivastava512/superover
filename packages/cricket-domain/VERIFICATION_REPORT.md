# WP4 — Independent Verification Report: Isolated Cricket Domain

**Status:** CONDITIONAL PASS (see §Verdict)
**Package:** `packages/cricket-domain` (isolated cricket domain, T16 Pass 2)
**Verified revision:** `fc4ac6932ecadb375938649e39aeb309aa84b077` (short `fc4ac69`), the head of
implementation **PR #2**. Base revision `4c0c03b`. Both the implementation suite and this
independent suite run against that revision (verification branch `cricket-domain-verify` cut from
`fc4ac69`).
**Environment:** Node v24.15.0, TypeScript 5.9.3, Vitest 3.2.7.

This report was produced by the **independent verification workstream**, not the implementation
author. Expected behavior was derived from the authoritative sources (organizer brief, decision
registry D01–D03/S01–S13/T15, K01–K35 edge-case matrix, invariant catalogue, and the frozen
`CONTRACT.md`) *before* the implementation's own tests were consulted. No expected result in this
suite was copied from the implementation's tests or helpers (V12 / T16 Pass 2).

---

## 1. Scope and method

Independent tests authored under `verification/`, organized by the three V12 legs plus the T15
replay-integrity leg:

| File | Purpose (leg) | Source of expectations |
| --- | --- | --- |
| `examples.test.ts` | Example-based (K-matrix + S12 terminal + INNI terminal + strike/bowler rotation + rejection corpus) | Registry K-matrix, S03/S05/S12/S13, INNI catalogue — re-derived, not copied |
| `invariants.test.ts` | Invariant-based (CRIC-002/003/004/005/007/033/034/041, INNI-001/002/011) + immutability (S10, CRIC-041) | Invariant catalogue, registry invariants |
| `generator.test.ts` | Generator validation + sampling boundaries (CRIC-038/039/042/043, CONTRACT item 8) | CONTRACT item 8 (frozen lower-inclusive sampling), invariant catalogue |
| `simulation.test.ts` | Seeded randomized simulation × 1,000 (V12 third leg) + reference-model oracle + T15 replay | Independent `reference.ts` oracle + invariant catalogue + T15 |
| `replay.test.ts` | Replay reconstruction + corrupted-history integrity (T15, S12, REPL-023, CRIC-031/032) | T15 comparison contract |
| `defects.test.ts` | Documents findings F1/F2 as *current* behavior (reproducible evidence) | §4 findings |
| `reference.ts` | **Independent cricket reducer (oracle)** — recomputes live innings facts from S03/S12/D01/D03; closes the T15 "shared-engine" gap that replay-consistency alone cannot prove | Registry S03/S12, D01/D03 |
| `helpers.ts` | Synthetic fixtures + trace drivers only (no expectations) | S01 roster shape |

The reference model (`reference.ts`) is the key oracle: replay consistency cannot by itself prove
scoring is *correct* (both paths share the engine), so the simulation cross-checks the domain
state against an independently-written reducer on **every live delivery**, field-for-field.

## 2. Actual test results (commands and observed outcomes)

Implementation suite at the pinned revision:
```
npm run typecheck   # tsc --noEmit -p tsconfig.json  → clean
npm test            # vitest run                     → 5 files, 67 passed (67), 0 failed
```
- facts 7, replay 7, invariants 9, scorer 35, generator 9 — **67/67 green**.

Independent suite:
```
npx tsc --noEmit -p verification/tsconfig.json            # → clean (0 errors)
npx vitest run --config verification/vitest.config.ts      # → 6 files, 104 passed (104), 0 failed
```
- defects 4, invariants 18, replay 12, examples 51, generator 17, simulation 2 — **104/104 green**.

Seeded-simulation evidence (logged, reproducible):
```
[WP4 sim] 1000 matches · seeds 100000–100999 · avg 62 deliveries ·
results={"wickets":453,"runs":528,"tie":19} ·
innings1(all_out=0, over_limit=1000) · innings2(chase=453, all_out=2, over_limit=545)
```
Each of the 1,000 trials: per-delivery `invariantViolations` empty, reference-oracle agreement on
every live delivery, deterministic re-run of seed 100000 reproduces trial 0, and a full
`replay`/`verifyReplay` to the terminal state passes. A per-trial delivery cap bounds execution
(CRIC-042) and was never hit.

> Determinism note: the seed set, the fixed weight table, and the distribution above are recorded
> as evidence for this fixed configuration. They are **not** calibrated acceptance thresholds
> (S06/S14: the final numeric distribution is not approved). All-out first-innings is 0 by design
> of this weight table (wicket mass ≈ 5.35%/ball ⇒ ~1.6 expected wickets/innings) and is therefore
> witnessed deterministically in `examples.test.ts` (K24, INNI-019), not by the sweep.

## 3. Requirements + invariant coverage matrix

| Decision / requirement | Invariant(s) | Verified by | Result |
| --- | --- | --- | --- |
| D01 format: 5 overs × 6 legal balls, 11 players, 10 wickets (30 legal balls, INNI-001/002) | CRIC-005, INNI-001/002 | `invariants.test.ts`, K23/K24 | ✅ |
| S01 fixed five-bowler over rotation; persisted toss fixes batting order; fielding side bowls (CRIC-036) | CRIC-036 | `examples.test.ts` (bowler rotation), K23 | ✅ |
| S02 supported-outcome baseline; reject unsupported/invalid input, state unchanged | CRIC-020/027/029/030 | rejection corpus (`examples`), F1 (`defects`) | ✅ baseline / ⚠️ F1 |
| S03 strike rotation: odd completed running runs swap; end-of-over rotation; replacement batter faces; penalties/boundaries alone never rotate (CRIC-014/015/016) | CRIC-014/015/016 | `examples.test.ts` (strike/bowler), K05/K12/K16/K17/K18 | ✅ (⚠️ K17 matrix conflict, §5) |
| S04 display: overs `q.r`, run rate `6·runs/legal` 2dp, null at zero balls (CRIC-007) | CRIC-007 | K01/K02/K15/K19, `invariants` | ✅ |
| S05 target = first total + 1; result: wickets (margin 10−chasing wickets) / runs / tie | — | K23/K29/K30, `invariants` | ✅ |
| S12 credit rule: wide=1 extra; no-ball=bat+1; wicket=0+dismissal; legal runs to batter; terminal-chase truncation (penalty-alone wins truncate; qualifying boundary credited in full; running runs truncated) | CRIC-002/004/009/020 | K01–K06, S12 witnesses, K25–K28 | ✅ |
| S13 exactly one settlement-triggering closure per started over; snapshot-before-advance; no duplicate coincident closure | — | INNI-018/019, "coincident facts" test, K28 | ✅ |
| S10 immutability (CRIC-041): valid transition never mutates frozen input; invalid returns same object; no nested aliasing | CRIC-041 | `invariants.test.ts` immutability block | ✅ |
| S06/S14 generator weight-agnostic; determinism (CRIC-038); every sampled proposal accepted (CRIC-039); validateWeights (CRIC-042); sampling boundary lower-inclusive, zero-weight never selected (CRIC-043, CONTRACT item 8) | CRIC-038/039/042/043 | `generator.test.ts` | ✅ |
| T15 replay: pure function of (config, canonical history); field-by-field `verifyReplay`; corrupt/dup/missing/out-of-order/misattributed/non-canonical/post-match all **reported, never passed** (REPL-023) | CRIC-031/032, REPL-023 | `replay.test.ts` | ✅ |
| INNI-019 nextBatterIndex plateaus at 11 on the 10th wicket (no 11th batter) | INNI-019 | K24, INNI-019 witness | ✅ |

## 4. Findings by severity

- **F1 — minor (input-validation gap, boundary only).** A *supported-kind* proposal that smuggles
  an extra outcome field is **accepted with the extras silently dropped**, rather than rejected.
  Repro (documented, passing, in `defects.test.ts`):
  - `{ kind:'wide', runs:4, qualifyingBoundary:true }` → scored as a plain wide, `extrasDelta=1`
    (the smuggled 4/boundary is dropped), `ok=true`.
  - `{ kind:'noball', batRuns:0, qualifyingBoundary:false, byes:2 }` → scored as a plain no-ball,
    `teamDelta=1` (byes dropped), `ok=true`.
  Why it matters: S02 requires the scorer to reject "unsupported or invalid input" *independently
  of the generator*, and CRIC-030 requires state to be unchanged on rejection. The blast radius is
  limited — the 18-atomic generator vocabulary can never emit such a payload — but this boundary
  is what a future transport layer will call, so it should reject structurally-inconsistent
  payloads of a supported kind (exhaustiveness check: `wide` carries no runs/boundary; `noball`
  carries no byes/dismissal fields).
- **F2 — informational (likely-correct; record so it is not "fixed").** K06 (wide superseded by
  no-ball) has no atomic in the 18-outcome vocabulary, so it is rejected as `unsupported_delivery`
  (out-of-vocabulary) rather than `invalid_delivery`. This matches the K-matrix's "Defer —
  optional-B" classification; the rejection reason is "unsupported," not "invalid," purely
  because there is no supported kind to attach it to. Not a defect.
- **No confirmed scoring-correctness defect.** The independent reference-model oracle agreed with
  the domain on every live delivery across all 1,000 seeded matches and the full example corpus;
  no mis-score, strike-rotation error, or terminal-truncation error was found.

## 5. Open conflicts / residual risks (reported, not resolved)

- **K17 / S03 matrix conflict (open).** The K-matrix worked trace for K17 is annotated "B faces,"
  which conflicts with the resolved S03 decision ("A faces" per the S03 strike rule). Per
  AGENTS.md, a conflict between the matrix and a resolved registry decision is *reported, not
  silently resolved*. `examples.test.ts` K17 asserts the S03-determined strike and documents the
  conflict in a comment. **The owner must reconcile the K-matrix annotation against S03.**
- **D08 (adjacent-payout 3-point rule) is still OPEN** in the registry and is out of scope for
  the isolated domain; flagged here only as a downstream residual risk.
- No secrets or unrelated files entered the verification diff (see §6).

## 6. Changes and branch

- Branch `cricket-domain-verify`, cut from `fc4ac69`. Adds `packages/cricket-domain/verification/`
  (test suite + `reference.ts` oracle + helpers + `tsconfig.json` + `vitest.config.ts`) and this
  report. **No production source (`src/`) was modified** — appropriate for the verifier role.
- Private working files (`requirements/`, `validation/`, `WORK_PACKAGES.md`,
  `HANDOFF_CRICKET_DOMAIN.md`, `data/Calibrate Ipl Probabilities.py`) are **excluded** from the
  public diff, per the confidentiality constraint.

## 7. Verdict and merge blockers

**Verdict: CONDITIONAL PASS.** The domain's *logic* is correct and independently verified
(example + invariant + 1,000-match reference-oracle + T15 replay-integrity legs, all green,
typecheck clean on both suites). The condition is the minor boundary-validation gap **F1**,
which should be closed before the domain is exposed to a real transport (direct-API misuse
currently drops smuggled extra fields instead of rejecting them).

**Recommended merge blockers / next actions (owner's call — nothing auto-executed):**
1. **Close F1** (minor, targeted): add a supported-kind payload exhaustiveness check in the
   scorer's boundary validation so structurally-inconsistent payloads are rejected (state
   unchanged, `invalid_delivery`) rather than accepted with fields dropped.
2. **Reconcile K17 vs S03** in the K-matrix annotation (open conflict, §5).
3. Leave **F2** as-is (documented, not a defect).
4. **Do not merge either PR** from this workstream; hand the decision to the owner.
