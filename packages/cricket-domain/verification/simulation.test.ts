/**
 * WP4 (T16 Pass 2) — seeded randomized simulation (V12 "seeded randomized
 * simulation" leg; CRIC-042 bound; CRIC-038 determinism; T15 replay).
 *
 * 1,000 reproducible full matches (one distinct seed each, seeds 100000–
 * 100999, recorded here as evidence). For every accepted delivery we:
 *   1. assert `invariantViolations(nextState)` is empty — the per-delivery
 *      invariant check required by the T15 cadence;
 *   2. cross-check the domain state against the *independent reference model*
 *      (reference.ts) while play is still live — the oracle that closes the
 *      T15 "shared-engine" gap (replay consistency alone cannot prove
 *      scoring correctness); and
 *   3. at match end, replay the entire canonical history and verify it
 *      field-by-field against the terminal state (T15 / CRIC-031/032).
 *
 * A per-trial delivery cap bounds each run so a defective generator fails
 * fast instead of hanging (CRIC-042; the cap is a test bound, not a
 * product limit — it is asserted never to be hit on the fixed weight table).
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  createMatchState,
  invariantViolations,
  replay,
  scoreDelivery,
  verifyReplay,
  WeightedDeliveryGenerator,
  seededRng,
  type CreditedDelivery,
  type DeliveryProposal,
  type MatchState,
  type OutcomeWeights,
} from '../src/index.js';
import { makeConfig } from './helpers.js';
import { newRefInnings, refAdvance, refCredit, refView, type RefInnings } from './reference.js';

const TRIALS = 1000;
const SEED_BASE = 100_000;
/** Bounded execution (CRIC-042): a non-progressing generator must fail, not hang. */
const DELIVERY_CAP = 400;

/** Fixed exact weight table (NOT the provisional calibration JSON — S06/S14
 *  leave the final numbers unapproved; the generator is weight-agnostic). */
const WEIGHTS: OutcomeWeights = {
  legal_dot: 24,
  legal_single: 27,
  legal_two: 11,
  legal_three: 3,
  'legal_four__boundary': 9,
  'legal_four__non_boundary': 3,
  'legal_six__boundary': 6,
  'legal_six__non_boundary': 1,
  'legal_wicket__bowled': 4,
  'legal_wicket__caught': 4,
  'legal_wicket__lbw': 2,
  simple_wide: 4,
  'noball__0': 1.5,
  'noball__1': 0.8,
  'noball__2': 0.4,
  'noball__3': 0.2,
  'noball__4__boundary': 0.3,
  'noball__6__boundary': 0.2,
};

interface TrialResult {
  seed: number;
  deliveries: number;
  resultType: 'wickets' | 'runs' | 'tie';
  innings1Reason: 'over_limit' | 'all_out' | 'chase_reached';
  innings2Reason: 'over_limit' | 'all_out' | 'chase_reached';
  hitDeliveryCap: boolean;
}

/** Run one full match under `seed`. Throws on the first invariant violation,
 *  oracle mismatch, replay discrepancy or generator rejection. */
function runTrial(seed: number, config: ReturnType<typeof makeConfig>): TrialResult {
  const gen = new WeightedDeliveryGenerator(seededRng(seed), WEIGHTS);
  const credits: CreditedDelivery[] = [];
  let seq = 0;
  let deliveries = 0;

  const checkInvariants = (label: string, state: MatchState): void => {
    const v = invariantViolations(state);
    if (v.length !== 0) {
      throw new Error(`seed ${seed} ${label}: invariant violation: ${JSON.stringify(v)}`);
    }
  };
  const checkOracle = (label: string, state: MatchState, ref: RefInnings): void => {
    const rv = refView(ref);
    const inn = state.innings;
    const fielding = config.teams[(1 - state.battingTeam) as 0 | 1];
    const expectedBowler = fielding.bowlingOrder[inn.currentOverIndex];
    let batterMismatch = false;
    for (const id of ref.battingOrder) {
      const stat = inn.batterStats[id];
      if (
        !stat ||
        stat.runs !== (rv.batterRuns[id] ?? 0) ||
        stat.dismissed !== rv.dismissed.has(id)
      ) {
        batterMismatch = true;
        break;
      }
    }
    const expectedBattingTeam = state.inningsNumber === 1 ? 0 : 1;
    const expectedChase = state.inningsNumber === 2;
    const inningsEnded =
      inn.wickets === 10 ||
      inn.legalBalls === 30 ||
      (inn.isChase && inn.target !== undefined && inn.teamRuns >= inn.target);
    const expectedCompleted =
      state.inningsNumber === 1 ? (inningsEnded ? 1 : 0) : inningsEnded ? 2 : 1;
    const expectedTarget =
      state.inningsNumber === 2 ? (state.completedInnings[0]?.teamRuns ?? -1) + 1 : undefined;
    const mismatch =
      inn.teamRuns !== rv.teamRuns ||
      inn.wickets !== rv.wickets ||
      inn.extras !== rv.extras ||
      inn.legalBalls !== rv.legalBalls ||
      inn.striker !== rv.striker ||
      inn.nonStriker !== rv.nonStriker ||
      inn.nextBatterIndex !== rv.nextBatterIndex ||
      inn.currentOverIndex !== rv.currentOverIndex ||
      inn.currentOverLegalBalls !== rv.currentOverLegalBalls ||
      inn.currentOverRuns !== rv.currentOverRuns ||
      inn.bowler !== expectedBowler ||
      batterMismatch ||
      state.battingTeam !== expectedBattingTeam ||
      inn.isChase !== expectedChase ||
      inn.target !== expectedTarget ||
      state.completedInnings.length !== expectedCompleted ||
      (state.inningsNumber === 1 && state.result !== undefined) ||
      (state.inningsNumber === 2 && inningsEnded !== (state.result !== undefined));
    if (mismatch) {
      throw new Error(
        `seed ${seed} ${label}: oracle mismatch domain=${JSON.stringify({
          t: inn.teamRuns,
          w: inn.wickets,
          e: inn.extras,
          lb: inn.legalBalls,
          s: inn.striker,
          ns: inn.nonStriker,
          nbi: inn.nextBatterIndex,
          ovi: inn.currentOverIndex,
          obl: inn.currentOverLegalBalls,
          cor: inn.currentOverRuns,
          bowler: inn.bowler,
          battingTeam: state.battingTeam,
          inningsNumber: state.inningsNumber,
          isChase: inn.isChase,
          target: inn.target,
          completed: state.completedInnings.length,
          result: state.result,
          batterStats: inn.batterStats,
        })} ref=${JSON.stringify({
          t: rv.teamRuns,
          w: rv.wickets,
          e: rv.extras,
          lb: rv.legalBalls,
          s: rv.striker,
          ns: rv.nonStriker,
          nbi: rv.nextBatterIndex,
          ovi: rv.currentOverIndex,
          obl: rv.currentOverLegalBalls,
          cor: rv.currentOverRuns,
          bowler: expectedBowler,
          batterRuns: rv.batterRuns,
          dismissed: [...rv.dismissed],
        })}`,
      );
    }
  };
  // A single draw per delivery feeds BOTH the reference model and the domain,
  // so the two can be compared field-for-field on the identical input. (If
  // `step` drew its own proposal, the reference and domain would each consume
  // a different RNG value and diverge from delivery 1.)
  const step = (label: string, state: MatchState, p: DeliveryProposal): MatchState => {
    deliveries += 1;
    if (deliveries > DELIVERY_CAP) {
      throw new Error(`seed ${seed}: delivery cap ${DELIVERY_CAP} exceeded — non-progressing generator`);
    }
    const r = scoreDelivery(state, p);
    // CRIC-039: a generated proposal on a live state is always accepted.
    if (!r.ok) {
      throw new Error(`seed ${seed} ${label}: proposal ${JSON.stringify(p)} rejected (${r.rejection})`);
    }
    seq += 1;
    credits.push({ ...r.facts!.delivery, seq });
    checkInvariants(label, r.state);
    return r.state;
  };

  // ---- Innings 1 (team 0 bats first in this config). ----------------------
  let ref1: RefInnings = newRefInnings(config.teams[0].battingOrder, 0);
  let first: MatchState = createMatchState(config);
  for (;;) {
    const p = gen.propose();
    // The reference mirrors the live proposal exactly (S12: on a live
    // delivery the proposal is the credited delivery).
    const c = refCredit(p, refView(ref1).striker);
    first = step('i1', first, p);
    const inningsEnded = first.completedInnings.length === 1;
    ref1 = refAdvance(ref1, c, inningsEnded);
    checkOracle('i1', first, ref1);
    if (inningsEnded) break;
  }
  checkInvariants('i1-final', first);
  const in1Reason = first.completedInnings[0]!.reason;
  const adv = advanceInnings(first);
  if (!adv.ok) throw new Error(`seed ${seed}: advanceInnings failed: ${adv.rejection}`);
  let s2: MatchState = adv.state!;

  // ---- Innings 2 (chase). ---------------------------------------------------
  let ref2: RefInnings = newRefInnings(config.teams[1].battingOrder, 1);
  let second: MatchState = s2;
  for (;;) {
    const p = gen.propose();
    const target = second.innings.target!;
    const c = refCredit(p, refView(ref2).striker, { teamRuns: ref2.teamRuns, target });
    second = step('i2', second, p);
    const inningsEnded = second.completedInnings.length === 2;
    ref2 = refAdvance(ref2, c, inningsEnded);
    checkOracle('i2', second, ref2);
    if (inningsEnded) break;
  }
  checkInvariants('i2-final', second);
  if (!second.result) {
    throw new Error(`seed ${seed}: match did not end within ${DELIVERY_CAP} deliveries`);
  }

  // ---- T15: full replay against the terminal state. -------------------------
  // (1) The seq-marked history reconstructs cleanly through the durable-
  //     sequence contiguity branch (REPL-023):
  const rp = replay(config, credits);
  if (!rp.ok) throw new Error(`seed ${seed}: replay discrepancy: ${rp.discrepancy}`);
  // (2) The live-checkpoint field comparison must use a seq-LESS history:
  //     the pure domain never allocates a durable seq on its live `lastDelivery`
  //     (T04/T05), so a seq-marked replay would differ from the live state by
  //     exactly that one opaque marker and would never verify.
  const noSeq = credits.map((c) => {
    const { seq: _s, ...rest } = c;
    void _s;
    return rest;
  });
  const vr = verifyReplay(config, noSeq, second);
  if (!vr.verified) throw new Error(`seed ${seed}: replay verification failed: ${vr.discrepancy}`);

  return {
    seed,
    deliveries,
    resultType: second.result!.type,
    innings1Reason: in1Reason,
    innings2Reason: second.completedInnings[1]!.reason,
    hitDeliveryCap: deliveries > DELIVERY_CAP,
  };
}

describe(`seeded simulation × ${TRIALS} reproducible matches`, () => {
  it(
    'reconstructs, invariant-checks every delivery, oracle-checks against the reference model, and replays to the terminal state',
    () => {
      const config = makeConfig();
      const results: TrialResult[] = [];
      for (let i = 0; i < TRIALS; i++) {
        results.push(runTrial(SEED_BASE + i, config));
      }

      expect(results.length).toBe(TRIALS);
      expect(results.every((r) => !r.hitDeliveryCap)).toBe(true);
      // Every match ended deterministically; a re-run of any seed is identical.
      expect(runTrial(SEED_BASE, config)).toEqual(results[0]!);

      // Outcome-distribution evidence (recorded per OPER-010; thresholds are
      // sanity bounds on the fixed seed/weight set, not calibrated checks).
      const byResult: Record<TrialResult['resultType'], number> = { wickets: 0, runs: 0, tie: 0 };
      let in1AllOut = 0;
      let in1OverLimit = 0;
      let in2Chase = 0;
      let in2AllOut = 0;
      let in2OverLimit = 0;
      let totalDeliveries = 0;
      for (const r of results) {
        byResult[r.resultType] += 1;
        if (r.innings1Reason === 'all_out') in1AllOut += 1;
        if (r.innings1Reason === 'over_limit') in1OverLimit += 1;
        if (r.innings2Reason === 'chase_reached') in2Chase += 1;
        if (r.innings2Reason === 'all_out') in2AllOut += 1;
        if (r.innings2Reason === 'over_limit') in2OverLimit += 1;
        totalDeliveries += r.deliveries;
      }
      expect(byResult.wickets + byResult.runs + byResult.tie).toBe(TRIALS);
      expect(byResult.wickets).toBeGreaterThan(0); // successful chases occurred
      // The fixed table's wicket mass is 10/94 ≈ 10.64% per legal ball
      // (~3.19 expected wickets per innings). P(Bin(30, 10/94) ≥ 10) ≈ 0.000744,
      // so a first-innings all-out is rare on this seed set and is witnessed
      // DETERMINISTICALLY in examples.test.ts (K24, INNI-019). Record the
      // count as evidence; require only the distributional facts the table
      // actually guarantees.
      expect(in1AllOut + in1OverLimit).toBe(TRIALS); // every innings 1 ended
      expect(in1OverLimit).toBeGreaterThan(0); // over-limit first innings occurred
      expect(in2Chase + in2AllOut + in2OverLimit).toBe(TRIALS);
      expect(totalDeliveries / TRIALS).toBeGreaterThan(10);

      // eslint-disable-next-line no-console
      console.log(
        `[WP4 sim] ${TRIALS} matches · seeds ${SEED_BASE}–${SEED_BASE + TRIALS - 1} · ` +
          `avg ${Math.round(totalDeliveries / TRIALS)} deliveries · results=${JSON.stringify(byResult)} · ` +
          `innings1(all_out=${in1AllOut}, over_limit=${in1OverLimit}) · ` +
          `innings2(chase=${in2Chase}, all_out=${in2AllOut}, over_limit=${in2OverLimit})`,
      );
    },
    120_000,
  );
});

describe('generator determinism across independent runs (CRIC-038)', () => {
  it('identical seed + weights → identical 2,000-step proposal stream', () => {
    const stream = (seed: number) => {
      const g = new WeightedDeliveryGenerator(seededRng(seed), WEIGHTS);
      return Array.from({ length: 2000 }, () => g.propose());
    };
    expect(stream(31337)).toEqual(stream(31337));
  });
});
