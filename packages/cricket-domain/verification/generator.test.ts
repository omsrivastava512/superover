/**
 * WP4 (T16 Pass 2) — generator validation and sampling-boundary checks
 * (CRIC-042, CRIC-043, CRIC-038, CRIC-039; CONTRACT item 8, S06/S12).
 *
 * Expected outcomes are derived from CONTRACT item 8 (the frozen
 * lower-inclusive sampling convention) and the invariant catalogue — not from
 * the implementation's generator tests. The weight table used is a
 * small exact fixture chosen here; the provisional calibration JSON is
 * deliberately NOT imported (S06/S14: no final numeric distribution is
 * approved).
 */
import { describe, expect, it } from 'vitest';
import {
  ATOMIC_OUTCOMES,
  WeightedDeliveryGenerator,
  buildProposal,
  createMatchState,
  scoreDelivery,
  seededRng,
  validateWeights,
  type AtomicOutcome,
  type DeliveryProposal,
  type OutcomeWeights,
  type RngSource,
} from '../src/index.js';
import { makeConfig } from './helpers.js';

/** A valid all-positive weight table over the full 18-atomic vocabulary. */
const ALL_POSITIVE: OutcomeWeights = {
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

const zeroExcept = (entries: Partial<Record<AtomicOutcome, number>>): OutcomeWeights => {
  const t = {} as Record<AtomicOutcome, number>;
  for (const o of ATOMIC_OUTCOMES) t[o] = 0;
  for (const [k, v] of Object.entries(entries)) t[k as AtomicOutcome] = v!;
  return t;
};

/** An RngSource that replays a fixed script of [0,1) draws. */
function scriptedRng(values: number[]): RngSource {
  let i = 0;
  return {
    next() {
      const v = values[i]!;
      i += 1;
      if (v < 0 || v >= 1) throw new Error(`scripted draw ${v} outside [0,1)`);
      return v;
    },
  };
}

describe('validateWeights (CRIC-042)', () => {
  it('accepts a valid all-positive table (normalization is part of sampling, so unscaled masses pass)', () => {
    expect(validateWeights(ALL_POSITIVE).ok).toBe(true);
    expect(validateWeights(zeroExcept({ legal_single: 1 })).ok).toBe(true);
  });

  it('rejects a missing weight key', () => {
    const t: Record<AtomicOutcome, number> = { ...ALL_POSITIVE };
    delete (t as unknown as Record<string, number>)['legal_dot'];
    const r = validateWeights(t as unknown as OutcomeWeights);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/missing weight/);
  });

  it('rejects an unsupported extra key', () => {
    const r = validateWeights({
      ...ALL_POSITIVE,
      bye: 1,
    } as unknown as OutcomeWeights);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/unsupported outcome category/);
  });

  it('rejects a negative weight', () => {
    const r = validateWeights({ ...ALL_POSITIVE, legal_dot: -1 } as OutcomeWeights);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/negative/);
  });

  it('rejects a non-finite weight (NaN or Infinity)', () => {
    expect(validateWeights({ ...ALL_POSITIVE, legal_single: NaN } as unknown as OutcomeWeights).ok).toBe(false);
    expect(
      validateWeights({ ...ALL_POSITIVE, legal_single: Number.POSITIVE_INFINITY } as unknown as OutcomeWeights).ok,
    ).toBe(false);
  });

  it('rejects a zero-total-mass table', () => {
    const r = validateWeights(zeroExcept({}) as unknown as OutcomeWeights);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/zero total mass/);
  });

  it('rejects a table with no legal-ball mass (cannot advance the innings)', () => {
    // All weight on illegal outcomes: the match can never get 30 legal balls
    // or ten wickets via a legal delivery, so it cannot progress.
    const r = validateWeights(zeroExcept({ simple_wide: 3, 'noball__0': 3 }));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/no legal-ball mass/);
  });

  it('rejects a table whose finite weights overflow the total to Infinity (ASM-19)', () => {
    const r = validateWeights({
      ...ALL_POSITIVE,
      legal_dot: 1e308,
      legal_single: 1e308,
    } as OutcomeWeights);
    expect(r.ok).toBe(false);
  });
});

describe('constructor rejects an invalid table (a non-progressing generator must not hang)', () => {
  it('throws a RangeError for a zero-legal-mass table', () => {
    const bad = zeroExcept({ simple_wide: 1 });
    expect(() => new WeightedDeliveryGenerator(seededRng(1), bad)).toThrow(RangeError);
  });
  it('constructs fine for a valid table', () => {
    expect(() => new WeightedDeliveryGenerator(seededRng(1), ALL_POSITIVE)).not.toThrow();
  });
});

describe('CRIC-043 sampling boundaries (CONTRACT item 8, lower-inclusive)', () => {
  // Two non-zero buckets: dot=0.5, single=0.5. cumulative = [0.5, 1, 1, ...].
  const twoBucket = zeroExcept({ legal_dot: 1, legal_single: 1 });
  const proposeAt = (u: number): DeliveryProposal =>
    new WeightedDeliveryGenerator(scriptedRng([u]), twoBucket).propose();

  it('a draw in [0,0.5] maps to the first (lower) bucket', () => {
    for (const u of [0.0, 0.25, 0.49999, 0.5]) {
      expect(proposeAt(u), `u=${u}`).toEqual({ kind: 'legal', runs: 0, qualifyingBoundary: false });
    }
  });
  it('a draw in (0.5,1) maps to the second bucket', () => {
    for (const u of [0.5000001, 0.75, 0.999999]) {
      expect(proposeAt(u), `u=${u}`).toEqual({ kind: 'legal', runs: 1, qualifyingBoundary: false });
    }
  });

  it('a 3-bucket table respects two internal boundaries (lower-inclusive at each)', () => {
    const three = zeroExcept({ legal_dot: 1, legal_single: 1, legal_two: 1 }); // 1/3 each
    const p = (u: number): DeliveryProposal => new WeightedDeliveryGenerator(scriptedRng([u]), three).propose();
    const third = 1 / 3;
    const twoThirds = 2 / 3;
    expect(p(0)).toMatchObject({ kind: 'legal', runs: 0 });
    expect(p(third)).toMatchObject({ runs: 0 }); // boundary belongs to the LOWER (dot) bucket
    expect(p(third + 1e-9)).toMatchObject({ runs: 1 });
    expect(p(twoThirds)).toMatchObject({ runs: 1 }); // boundary belongs to the LOWER (single) bucket
    expect(p(twoThirds + 1e-9)).toMatchObject({ runs: 2 });
    expect(p(0.999999)).toMatchObject({ runs: 2 });
  });

  it('a zero-weight outcome is never selected across a sweep of draws', () => {
    const t = zeroExcept({ legal_dot: 1, legal_single: 1, legal_six__boundary: 1 });
    const gen = new WeightedDeliveryGenerator(scriptedRng(denseDraws()), t);
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const p = gen.propose();
      const key = JSON.stringify(p);
      seen.add(key);
      // legal_two (weight 0) must never appear
      expect(key, `zero-weight outcome drawn at i=${i}`).not.toMatch(/legal_two|\"runs\":\s*2\b/);
    }
    expect(seen.size).toBe(3); // only the three non-zero outcomes
  });

  it('a leading zero-weight bucket is never selected at u=0 (ASM-08)', () => {
    const t = zeroExcept({ legal_single: 1 });
    const p = new WeightedDeliveryGenerator(scriptedRng([0]), t).propose();
    expect(p).toEqual({ kind: 'legal', runs: 1, qualifyingBoundary: false });
  });

  it('a trailing zero-weight bucket is never selected near u=1 (ASM-08)', () => {
    // Last atomic outcome has weight 0; a draw just below 1 must still land
    // on a positive-weight bucket, not the trailing zero.
    const t = zeroExcept({ legal_dot: 1, legal_single: 4, legal_two: 1, legal_three: 1 });
    const p = new WeightedDeliveryGenerator(scriptedRng([0.9999999999999999]), t).propose();
    expect(p).toEqual({ kind: 'legal', runs: 3, qualifyingBoundary: false });
  });
});

/** Dense [0,1) sweep including near-boundary values. */
function denseDraws(): number[] {
  const out: number[] = [];
  for (let i = 0; i < 10_000; i++) out.push(i / 10_000);
  return out;
}

describe('CRIC-038 determinism (same seed + config + draw order → same sequence)', () => {
  it('two generators with the same seed produce identical proposal sequences', () => {
    const run = (seed: number) => {
      const gen = new WeightedDeliveryGenerator(seededRng(seed), ALL_POSITIVE);
      return Array.from({ length: 500 }, () => JSON.stringify(gen.propose()));
    };
    expect(run(42)).toEqual(run(42));
  });
  it('different seeds produce different sequences (with overwhelming probability)', () => {
    const a = (() => {
      const g = new WeightedDeliveryGenerator(seededRng(1), ALL_POSITIVE);
      return Array.from({ length: 200 }, () => JSON.stringify(g.propose()));
    })();
    const b = (() => {
      const g = new WeightedDeliveryGenerator(seededRng(2), ALL_POSITIVE);
      return Array.from({ length: 200 }, () => JSON.stringify(g.propose()));
    })();
    expect(a).not.toEqual(b);
  });
});

describe('CRIC-039 every generated proposal is accepted by the scorer at a fresh state', () => {
  it('no sampled proposal is rejected as invalid or unsupported (sampled, not just scripted)', () => {
    const gen = new WeightedDeliveryGenerator(seededRng(7), ALL_POSITIVE);
    const state = createMatchState(makeConfig());
    for (let i = 0; i < 5_000; i++) {
      const p = gen.propose();
      const r = scoreDelivery(state, p);
      // A fresh 0/0 state accepts every structurally-valid supported proposal.
      expect(r.ok, `i=${i} ${JSON.stringify(p)}`).toBe(true);
      expect(r.rejection).toBeUndefined();
    }
  });

  it('buildProposal maps each atomic outcome to a structurally valid supported proposal', () => {
    for (const o of ATOMIC_OUTCOMES) {
      const p = buildProposal(o);
      const r = scoreDelivery(createMatchState(makeConfig()), p);
      expect(r.ok, o).toBe(true);
    }
  });
});
