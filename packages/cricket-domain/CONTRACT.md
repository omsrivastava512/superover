# Cricket domain — shared contract (Pass 0, T16)

This is the shared, frozen domain contract that the generator, scorer, and
replay implementations agree on before building (T16 Pass 0). It defines the
types in `src/types.ts`, the module boundaries, ownership, the
validation/error contract, RNG injection, and replay/compare. The exact data
shapes are authoritative here; the runtime behavior of each module is
implemented in its work package (WP2 scorer, WP3 generator + replay).

Authority: the approved decision registry (D01–D03, S01–S14,
T04–T05, T15, T16, V12, V14) and the K01–K35 cricket edge-case matrix. The
baseline is the **Option A supported-outcome set** (S02): legal bat runs
0/1/2/3/4/6, simple wides, no-balls (plus supported bat runs 0–3, and
boundary 4/6 only), and legal bowled/caught/LBW dismissals. Non-boundary
no-ball 4s and 6s are excluded. Byes, leg-byes, complex
extras, run-outs, stumpings, free-hit, Super Over and DLS are **not** in the
baseline and must be rejected by the scorer, not implemented.

## Module map and ownership

| Module | File | Owns | Consumes |
| --- | --- | --- | --- |
| Types | `src/types.ts` | All shared data shapes | — |
| State | `src/state.ts` | `createMatchState`, initial config, strike/rotation helpers | types |
| Scorer | `src/scorer.ts` | `scoreDelivery` pure immutable transition, validation, terminal facts | types, state |
| Generator | `src/generator.ts` | `WeightedDeliveryGenerator`, `validateWeights`, atomic vocab, proposal building | types |
| RNG | `src/rng.ts` | `RngSource` implementations: `seededRng` (mulberry32), `freshRng` | types |
| Replay | `src/replay.ts` | `replay`, `verifyReplay`, field comparison | types, state, scorer |
| Index | `src/index.ts` | Public exports | all |
| Tests | `test/*.test.ts` | Example/invariant/seeded-randomized tests (V12) | all |

Generator and scorer stay in one package so the shared types cannot drift
(V14). Each module has a single owner; no policy is duplicated across modules.

## Key contract decisions (mechanical, reversible — recorded, not new product choices)

1. **Flat 18-atomic-outcome vocabulary.** The generator samples from the
   authoritative `atomic_joint_probabilities` table (S14): 18 mutually
   exclusive states. This avoids the rounding drift a two-stage
   primary→conditional sampler would introduce, and it is exactly the sampling
   table the later calibration designates authoritative. The generator accepts
   any `OutcomeWeights` the caller supplies; the shipped JSON is *not*
   hard-wired into the domain. The later finalized production table is the
   50/50 opening-plus-death blend; this package stays weight-agnostic.
2. **`qualifyingBoundary` flag.** A legal 4/6 carries a boolean distinguishing
   a *qualifying boundary* (credited in full even at a terminal chase cutoff —
   K27, INNI-005) from a *non-boundary* 4/6 (all-run score, credited as
   running runs — subject to terminal truncation). A no-ball 4/6 is supported
   only as a qualifying boundary. This is required by S12 so the credited
   record is reconstructable from the canonical delivery alone. For runs 0–3
   the flag must be `false`; the scorer validates this and rejects an
   inconsistent flag.
3. **Scorer input is a raw proposal; replay input is a credited delivery.**
   `scoreDelivery(state, proposal)` is the generator-facing, context-aware
   transition: it applies the terminal-cutoff credit rule (S05/S12) and returns
   the canonical `CreditedDelivery` + next state + facts.
   `replay`/`verifyReplay` take the already-credited, canonical
   `CreditedDelivery` records and reconstruct state *without* fresh RNG or
   double-adjudication (T15, S12). A helper `applyCredited(state, credit)`
   applies a canonical record directly, which replay uses.
4. **Terminal cutoff is a credit decision, not a rejection.** At a successful
   chase the scorer credits the winning runs (boundary in full, running runs
   only as many as needed, a no-ball penalty alone can win) and stops — no
   later bat action is applied (S12, K25–K28, INNI-005/006). A non-boundary
   legal 4/6 is treated as running runs and truncated to the need; the draft
   persistence schema already allows a truncated 5 from a non-boundary 6. If
   truncation leaves zero batter runs, `qualifier` is restated as `none`.
   The original state is preserved (S13) before the transition to a new
   innings/match is a *separate* orchestration step, not a side effect of the
   pure scorer.
5. **Immutability.** `scoreDelivery`/`applyCredited` never mutate their input,
   including nested `batterStats`/arrays; they build and return a new
   `MatchState`. Invalid or unsupported input returns the original state and
   `null` facts with a `rejection` reason (S10, CRIC-030/041).
6. **Sequence is opaque.** `CreditedDelivery.seq` is optional; the pure domain
   does *not* allocate durable sequence numbers (that is T04/T05, a later
   workstream). When `seq` is present, replay requires strictly increasing
   positive integers. Gaps are allowed (D05/W02). Replay does not require a
   1-based gap-free run.
7. **`lastDelivery`** is retained on `MatchState` so integrity/restart can
   verify the persisted state against its history position (T04, T15).
8. **Sampling boundary convention (CRIC-043).** The weighted generator
   samples with a single uniform draw per delivery (flat 18-atomic table,
   item 1). A draw `u` in [0, 1) maps to the *lowest* bucket whose
   cumulative mass is `>= u`; a draw landing exactly on a cumulative
   boundary belongs to the lower bucket. The cumulative table is clamped to
   [0, 1] so its final entry is exactly 1, and every valid draw maps to
   exactly one supported outcome — zero-weight outcomes are never selected.
   This freezes the boundary inclusivity without assuming calibrated weights.

## Error / validation contract

The scorer rejects, with no state mutation and `facts: null`, when:
- `match_complete` — a delivery is offered after a result exists (INNI-007).
- `unsupported_delivery` — an outcome outside the Option A vocabulary (e.g. a
  bye/leg-bye payload) reaches the boundary (S02, CRIC-027/030).
- `invalid_delivery` — a structurally inconsistent proposal (negative runs,
  a `qualifyingBoundary` flag with runs < 4, a dismissal on a no-ball, etc.).
- `malformed_state` — the state itself is inconsistent (e.g. striker not in the
  batting order).

Rejection reasons are the union `RejectionReason`. `AdvanceResult`,
`TransitionFacts`, and the over/innings/match closure shapes in `src/types.ts`
are the ratified Pass 0 API already consumed by the backend and the draft
schema. `CompletedInnings` stays aggregate-only; per-batter facts remain on
the live innings and on the credited-delivery history. No fabricated success,
no silent no-op, no default score (AGENTS §5).

## Test invocation

- `npm run typecheck` — `tsc --noEmit` over `src` + `test` (strict,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- `npm test` — Vitest, all example/invariant/seeded-randomized suites.
- Tests must derive expectations independently of the implementation (V12);
  randomized runs use a fixed seed set and are bounded so a broken generator
  fails rather than hangs (CRIC-042/043).
