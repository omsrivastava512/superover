/**
 * Weighted generation tests (S06, S14; CRIC-026/038/039/040/042/043,
 * V12): the 18-atomic sampler is reproducible per seed, only ever produces
 * supported outcomes, rejects invalid weight tables at the boundary, maps
 * scripted RNG boundary values deterministically, and a bounded seeded
 * full-match simulation is stable under the scorer's invariants.
 *
 * The weight tables below are small, exact and independent of the
 * provisional production calibration JSON (kept provisional on purpose).
 */
import { describe, expect, it } from 'vitest';
import {
  ATOMIC_OUTCOMES,
  buildProposal,
  createMatchState,
  freshRng,
  invariantViolations,
  scoreDelivery,
  advanceInnings,
  seededRng,
  WeightedDeliveryGenerator,
  validateWeights,
} from '../src/index.js';
import { makeConfig } from './helpers.js';
import type {
  AtomicOutcome,
  DeliveryProposal,
  MatchState,
  OutcomeWeights,
  RngSource,
} from '../src/index.js';

/** A full-table weight helper: every vocabulary key present; unspecified
 *  outcomes get zero mass. */
function weightsOf(masses: Partial<Record<AtomicOutcome, number>>): OutcomeWeights {
  const w = {} as Record<AtomicOutcome, number>;
  for (const o of ATOMIC_OUTCOMES) w[o] = masses[o] ?? 0;
  return w;
}

const fullTable = (): OutcomeWeights => {
  const w = {} as Record<AtomicOutcome, number>;
  for (const o of ATOMIC_OUTCOMES) w[o] = 1;
  return w;
};

/** Independent oracle: the exact supported proposal each atomic outcome
 *  must build (S02 supported vocabulary; CRIC-026: no excluded outcome). */
const EXPECTED_PROPOSAL: Record<AtomicOutcome, DeliveryProposal> = {
  legal_dot: { kind: 'legal', runs: 0, qualifyingBoundary: false },
  legal_single: { kind: 'legal', runs: 1, qualifyingBoundary: false },
  legal_two: { kind: 'legal', runs: 2, qualifyingBoundary: false },
  legal_three: { kind: 'legal', runs: 3, qualifyingBoundary: false },
  legal_four__boundary: { kind: 'legal', runs: 4, qualifyingBoundary: true },
  legal_four__non_boundary: { kind: 'legal', runs: 4, qualifyingBoundary: false },
  legal_six__boundary: { kind: 'legal', runs: 6, qualifyingBoundary: true },
  legal_six__non_boundary: { kind: 'legal', runs: 6, qualifyingBoundary: false },
  legal_wicket__bowled: { kind: 'wicket', dismissal: 'bowled' },
  legal_wicket__caught: { kind: 'wicket', dismissal: 'caught' },
  legal_wicket__lbw: { kind: 'wicket', dismissal: 'lbw' },
  simple_wide: { kind: 'wide' },
  noball__0: { kind: 'noball', batRuns: 0, qualifyingBoundary: false },
  noball__1: { kind: 'noball', batRuns: 1, qualifyingBoundary: false },
  noball__2: { kind: 'noball', batRuns: 2, qualifyingBoundary: false },
  noball__3: { kind: 'noball', batRuns: 3, qualifyingBoundary: false },
  noball__4__boundary: { kind: 'noball', batRuns: 4, qualifyingBoundary: true },
  noball__6__boundary: { kind: 'noball', batRuns: 6, qualifyingBoundary: true },
};

describe('atomic vocabulary (S14, CRIC-026)', () => {
  it('is exactly the 18 supported mutually-exclusive outcomes', () => {
    expect(ATOMIC_OUTCOMES).toHaveLength(18);
    expect(new Set(ATOMIC_OUTCOMES).size).toBe(18);
  });

  it('maps every outcome to the one supported proposal shape (never an excluded outcome)', () => {
    for (const o of ATOMIC_OUTCOMES) {
      expect(buildProposal(o), o).toEqual(EXPECTED_PROPOSAL[o]);
    }
  });

  it('every sampled proposal is structurally valid under the scorer (CRIC-039)', () => {
    // A fresh state accepts every supported proposal shape (terminal cutoffs
    // only truncate credit; they never reject). One delivery per outcome.
    let s = createMatchState(makeConfig('g39'));
    for (const o of ATOMIC_OUTCOMES) {
      const r = scoreDelivery(s, buildProposal(o));
      expect(r.ok, o).toBe(true);
      s = r.state;
    }
  });
});

describe('weight validation (CRIC-042)', () => {
  it('rejects negative, non-finite, missing-key, zero-mass, unsupported-category and no-legal-mass tables', () => {
    const cases: Array<[string, OutcomeWeights]> = [
      ['negative', { ...fullTable(), legal_dot: -1 } as OutcomeWeights],
      ['non-finite', { ...fullTable(), legal_dot: Number.NaN } as OutcomeWeights],
      ['infinite', { ...fullTable(), legal_single: Infinity } as OutcomeWeights],
      ['zero mass', weightsOf({})],
      ['unsupported category', { ...fullTable(), bye: 1 } as unknown as OutcomeWeights],
      ['missing key', { ...fullTable(), legal_dot: undefined } as unknown as OutcomeWeights],
      ['no legal mass', weightsOf({ simple_wide: 1, noball__0: 1 })],
      ['overflowed total', { ...fullTable(), legal_dot: 1e308, legal_single: 1e308 } as OutcomeWeights],
    ];
    for (const [label, w] of cases) {
      const res = validateWeights(w);
      expect(res.ok, label).toBe(false);
      expect(res.reason, label).toBeTruthy();
      // An invalid table must fail construction, not silently produce a
      // delivery: the constructor throws so no generator ever exists.
      expect(
        () => new WeightedDeliveryGenerator(seededRng(1), w),
        label,
      ).toThrow(RangeError);
    }
  });

  it('accepts any table with finite, nonnegative, positive-legal-mass weights (unscaled is fine)', () => {
    expect(validateWeights(weightsOf({ legal_dot: 3, legal_single: 1 })).ok).toBe(true);
    expect(validateWeights(weightsOf({ legal_dot: 0, legal_wicket__bowled: 1 })).ok).toBe(true);
    // A zero-weight table with one positive legal category is legal: the
    // generator simply never samples the zero categories.
    const g = new WeightedDeliveryGenerator(seededRng(9), weightsOf({ legal_wicket__caught: 2, legal_dot: 1 }));
    // Only the two positive-weight outcomes can ever be sampled; the zero-
    // weight categories are never selected (CRIC-043).
    const two = [EXPECTED_PROPOSAL.legal_wicket__caught, EXPECTED_PROPOSAL.legal_dot];
    for (let i = 0; i < 200; i++) {
      const p = g.propose();
      expect(two.some((e) => JSON.stringify(e) === JSON.stringify(p)), JSON.stringify(p)).toBe(true);
    }
  });
});

describe('seeded reproducibility (CRIC-038) and RNG independence (CRIC-040)', () => {
  it('the same seed + table + draw order reproduces the same proposal sequence', () => {
    const seq = (seed: number) => {
      const g = new WeightedDeliveryGenerator(seededRng(seed), fullTable());
      return Array.from({ length: 64 }, () => g.propose());
    };
    expect(seq(42)).toEqual(seq(42));
    // Different seeds diverge (randomness changes the event choice...).
    expect(seq(42)).not.toEqual(seq(43));
  });

  it('a seeded full-match simulation is deterministic and invariant-clean (CRIC-040/042 bound)', () => {
    const simulate = (seed: number) => {
      const config = makeConfig(`sim-${seed}`);
      const gen = new WeightedDeliveryGenerator(seededRng(seed), fullTable());
      let s = createMatchState(config);
      const credits: MatchState['lastDelivery'][] = [];
      // Bounded: a non-progressing generator must fail verification, not
      // hang. 300 deliveries comfortably covers two 5-over innings even
      // under the all-legal table's worst interleaving; treat a longer run
      // as a generator defect.
      let guard = 0;
      while (!s.result) {
        guard += 1;
        expect(guard).toBeLessThanOrEqual(300);
        if (s.inningsNumber === 1 && s.completedInnings.length === 1) {
          const adv = advanceInnings(s);
          expect(adv.ok).toBe(true);
          s = adv.state;
        }
        const r = scoreDelivery(s, gen.propose());
        expect(r.ok).toBe(true);
        expect(invariantViolations(r.state)).toEqual([]);
        credits.push(r.facts!.delivery);
        s = r.state;
      }
      return { state: s, credits };
    };
    const a = simulate(7);
    const b = simulate(7);
    expect(a.credits).toEqual(b.credits);
    expect(a.state).toEqual(b.state);
    expect(a.state.result).toBeDefined();
    // ...never the scoring rules: the state is fully explained by the
    // credit sequence, which the replay package verifies field by field.
  });

  it('freshRng yields draws in [0, 1) (S06)', () => {
    const rng = freshRng();
    for (let i = 0; i < 32; i++) {
      const u = rng.next();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
    }
  });
});

describe('scripted RNG boundary draws (CRIC-043)', () => {
  // A table with four positive categories, one unit each: cumulative
  // boundaries at 0.25, 0.5, 0.75 and 1.0 (all other outcomes zero weight).
  const table = weightsOf({ legal_dot: 1, legal_single: 1, legal_two: 1, legal_six__boundary: 1 });
  const draw = (u: number): DeliveryProposal => {
    const rng: RngSource = { next: () => u };
    return new WeightedDeliveryGenerator(rng, table).propose();
  };

  it('maps draws below/at/above every cumulative boundary under the frozen lower-inclusive convention', () => {
    // u in [0, 0.25) -> dot; exactly 0.25 -> dot (lower bucket); above -> single.
    expect(draw(0.0)).toEqual(EXPECTED_PROPOSAL.legal_dot);
    expect(draw(0.249999)).toEqual(EXPECTED_PROPOSAL.legal_dot);
    expect(draw(0.25)).toEqual(EXPECTED_PROPOSAL.legal_dot);
    expect(draw(0.250001)).toEqual(EXPECTED_PROPOSAL.legal_single);
    expect(draw(0.5)).toEqual(EXPECTED_PROPOSAL.legal_single);
    expect(draw(0.500001)).toEqual(EXPECTED_PROPOSAL.legal_two);
    expect(draw(0.75)).toEqual(EXPECTED_PROPOSAL.legal_two);
    expect(draw(0.750001)).toEqual(EXPECTED_PROPOSAL.legal_six__boundary);
    expect(draw(0.999999)).toEqual(EXPECTED_PROPOSAL.legal_six__boundary);
  });

  it('never selects a zero-weight outcome for any valid draw', () => {
    // CRIC-043: a table with leading, interior and trailing zero-weight
    // buckets. Every valid draw must land on a positive-weight outcome.
    const table = weightsOf({
      legal_single: 1,
      legal_two: 1,
      legal_wicket__bowled: 1,
    });
    const allowed = [
      EXPECTED_PROPOSAL.legal_single,
      EXPECTED_PROPOSAL.legal_two,
      EXPECTED_PROPOSAL.legal_wicket__bowled,
    ];
    const draws = [0, 0.000001, 0.333333, 0.333334, 0.666666, 0.666667, 0.999999];
    for (const u of draws) {
      const rng: RngSource = { next: () => u };
      const p = new WeightedDeliveryGenerator(rng, table).propose();
      expect(
        allowed.some((e) => JSON.stringify(e) === JSON.stringify(p)),
        `u=${u} selected ${JSON.stringify(p)}`,
      ).toBe(true);
    }
    const gen = new WeightedDeliveryGenerator(seededRng(1234), table);
    for (let i = 0; i < 2000; i++) {
      const p = gen.propose();
      expect(allowed.some((e) => JSON.stringify(e) === JSON.stringify(p)), JSON.stringify(p)).toBe(true);
    }
  });

  it('rejects an invalid RNG draw instead of inventing a delivery (ASM-08)', () => {
    const table = weightsOf({ legal_single: 1 });
    for (const u of [-0.1, 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const rng: RngSource = { next: () => u };
      expect(() => new WeightedDeliveryGenerator(rng, table).propose(), `u=${String(u)}`).toThrow(RangeError);
    }
  });
});
