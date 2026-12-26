/**
 * Configurable weighted delivery generation (S06, S14, V12).
 *
 * The generator is a *proposer only* (S12): it draws one of the 18
 * mutually-exclusive supported atomic outcomes (CRIC-026) from a
 * caller-supplied static weight table using an injectable `RngSource`, and
 * builds the corresponding `DeliveryProposal`. Whether the proposal is
 * credited — and how much — is the scorer's decision, never the generator's.
 *
 * Weight validation (CRIC-042): invalid tables must fail loudly at the
 * boundary, not silently produce a delivery or a skewed one. The exact
 * calibration numbers remain S14/T16; this module ships the *contract*,
 * not a hard-coded production table (the provisional JSON is deliberately
 * not imported here).
 */
import type {
  AtomicOutcome,
  DeliveryProposal,
  OutcomeWeights,
  RngSource,
  WeightValidationResult,
} from './types.js';
import type { DeliveryGenerator } from './types.js';

/** The authoritative 18-atomic-outcome vocabulary (S14). */
export const ATOMIC_OUTCOMES: readonly AtomicOutcome[] = [
  'legal_dot',
  'legal_single',
  'legal_two',
  'legal_three',
  'legal_four__boundary',
  'legal_four__non_boundary',
  'legal_six__boundary',
  'legal_six__non_boundary',
  'legal_wicket__bowled',
  'legal_wicket__caught',
  'legal_wicket__lbw',
  'simple_wide',
  'noball__0',
  'noball__1',
  'noball__2',
  'noball__3',
  'noball__4__boundary',
  'noball__6__boundary',
];

interface OutcomeSpec {
  kind: 'legal' | 'wide' | 'noball' | 'wicket';
  runs?: 0 | 1 | 2 | 3 | 4 | 6;
  qualifyingBoundary?: boolean;
  dismissal?: 'bowled' | 'caught' | 'lbw';
}

/**
 * The structural shape of a supported proposal per atomic outcome. This is
 * the single mapping point from the sampling vocabulary to the proposal
 * union; the scorer validates it independently (S12: the generator's
 * proposal is not the credited delivery).
 */
const OUTCOME_PROPOSAL: Record<AtomicOutcome, OutcomeSpec> = {
  legal_dot: { kind: 'legal', runs: 0 },
  legal_single: { kind: 'legal', runs: 1 },
  legal_two: { kind: 'legal', runs: 2 },
  legal_three: { kind: 'legal', runs: 3 },
  legal_four__boundary: { kind: 'legal', runs: 4, qualifyingBoundary: true },
  legal_four__non_boundary: { kind: 'legal', runs: 4, qualifyingBoundary: false },
  legal_six__boundary: { kind: 'legal', runs: 6, qualifyingBoundary: true },
  legal_six__non_boundary: { kind: 'legal', runs: 6, qualifyingBoundary: false },
  legal_wicket__bowled: { kind: 'wicket', dismissal: 'bowled' },
  legal_wicket__caught: { kind: 'wicket', dismissal: 'caught' },
  legal_wicket__lbw: { kind: 'wicket', dismissal: 'lbw' },
  simple_wide: { kind: 'wide' },
  noball__0: { kind: 'noball', runs: 0 },
  noball__1: { kind: 'noball', runs: 1 },
  noball__2: { kind: 'noball', runs: 2 },
  noball__3: { kind: 'noball', runs: 3 },
  noball__4__boundary: { kind: 'noball', runs: 4, qualifyingBoundary: true },
  noball__6__boundary: { kind: 'noball', runs: 6, qualifyingBoundary: true },
};

/**
 * Validate an `OutcomeWeights` table against CRIC-042. A valid table has:
 * - exactly the 18 vocabulary keys (no missing, no extras — extras are
 *   "unsupported categories");
 * - every weight finite and >= 0;
 * - finite positive total mass (zero-total and overflowed totals are rejected);
 * - positive legal-ball mass: at least one `legal_*` outcome has positive
 *   weight, so a delivery can actually advance the innings ("configurations
 *   unable to generate a legal delivery" are rejected).
 *
 * The table need not sum to exactly 1: normalization is part of sampling,
 * so callers may pass unscaled masses. The *shape* is what is validated.
 */
export function validateWeights(weights: OutcomeWeights): WeightValidationResult {
  if (typeof weights !== 'object' || weights === null) {
    return { ok: false, reason: 'weights must be an object' };
  }
  for (const outcome of ATOMIC_OUTCOMES) {
    if (!Object.hasOwn(weights, outcome)) {
      return { ok: false, reason: `missing weight for atomic outcome "${outcome}"` };
    }
    const w = weights[outcome];
    if (w === undefined) {
      return { ok: false, reason: `missing weight for atomic outcome "${outcome}"` };
    }
    if (typeof w !== 'number' || !Number.isFinite(w)) {
      return { ok: false, reason: `weight for "${outcome}" is not a finite number` };
    }
    if (w < 0) {
      return { ok: false, reason: `weight for "${outcome}" is negative` };
    }
  }
  // Extra keys are unsupported categories (CRIC-042).
  for (const key of Object.keys(weights as Record<string, number>)) {
    if (!(ATOMIC_OUTCOMES as readonly string[]).includes(key)) {
      return { ok: false, reason: `unsupported outcome category "${key}"` };
    }
  }
  const total = ATOMIC_OUTCOMES.reduce((sum, o) => sum + (weights[o] as number), 0);
  if (!Number.isFinite(total)) {
    return { ok: false, reason: 'total mass is not a finite number' };
  }
  if (total <= 0) {
    return { ok: false, reason: 'zero total mass' };
  }
  // A table that can never generate a legal ball cannot drive a match.
  const legalMass = ATOMIC_OUTCOMES.filter((o) => o.startsWith('legal_')).reduce(
    (sum, o) => sum + (weights[o] as number),
    0,
  );
  if (legalMass <= 0) {
    return { ok: false, reason: 'no legal-ball mass: cannot generate a legal delivery' };
  }
  return { ok: true };
}

/**
 * The static weighted generator (S06, S14). Construction validates the
 * weight table once (CRIC-042); an invalid table rejects the constructor
 * outright so an invalid configuration can never silently produce
 * deliveries. `propose()` draws one RNG sample and walks the cumulative
 * table; CRIC-043 boundary values map deterministically to one supported
 * outcome under the lower-inclusive convention frozen in CONTRACT.md item 8
 * (a draw maps to the lowest bucket whose cumulative mass is >= the draw;
 * the final clamped bucket reaches 1, so every valid draw maps to exactly
 * one supported outcome and no zero-weight outcome is ever selected).
 */
export class WeightedDeliveryGenerator implements DeliveryGenerator {
  /** The exact weight table the generator was built with (normalized). */
  readonly weights: Readonly<Record<AtomicOutcome, number>>;
  private readonly cumulative: readonly number[];

  constructor(private readonly rng: RngSource, weights: OutcomeWeights) {
    const check = validateWeights(weights);
    if (!check.ok) {
      throw new RangeError(`invalid outcome weights: ${check.reason}`);
    }
    const total = ATOMIC_OUTCOMES.reduce((sum, o) => sum + (weights[o] as number), 0);
    const normalized: Record<AtomicOutcome, number> = {} as Record<AtomicOutcome, number>;
    for (const o of ATOMIC_OUTCOMES) {
      normalized[o] = (weights[o] as number) / total;
    }
    this.weights = normalized;
    const cum: number[] = [];
    let running = 0;
    for (const o of ATOMIC_OUTCOMES) {
      running += normalized[o];
      cum.push(running);
    }
    // Guard against floating-point drift at the tail (a 1.0000000001 final
    // bucket would make the last outcome unsamplable): clamp to [0, 1].
    this.cumulative = cum.map((c) => Math.min(1, c));
  }

  /**
   * Draw one supported, structurally valid proposal (CRIC-039).
   *
   * Sampling convention (frozen here, CRIC-043): a uniform draw `u` in
   * [0,1) maps to the *lowest* bucket whose cumulative mass is `>= u`. A draw
   * that lands exactly on a cumulative boundary therefore belongs to the
   * lower bucket (the one whose cumulative reaches that value); because the
   * final clamped bucket tops out at 1, every valid `u` maps to exactly one
   * supported outcome and no zero-weight outcome is ever selected.
   */
  propose(): DeliveryProposal {
    const u = this.rng.next();
    if (!Number.isFinite(u) || u < 0 || u >= 1) {
      throw new RangeError(`invalid RNG draw: ${String(u)}`);
    }
    let i = 0;
    // Skip empty buckets, including a leading zero-weight outcome at u = 0.
    while (
      i < this.cumulative.length - 1 &&
      (this.weights[ATOMIC_OUTCOMES[i]!] === 0 || this.cumulative[i]! < u)
    ) {
      i++;
    }
    // A near-1 draw can land on a trailing zero-weight bucket after clamp.
    while (i > 0 && this.weights[ATOMIC_OUTCOMES[i]!] === 0) i--;
    return buildProposal(ATOMIC_OUTCOMES[i]!);
  }
}

/** Build the supported proposal for a single atomic outcome (CRIC-026:
 *  never an unsupported or excluded outcome). */
export function buildProposal(outcome: AtomicOutcome): DeliveryProposal {
  const spec = OUTCOME_PROPOSAL[outcome];
  switch (spec.kind) {
    case 'legal':
      return { kind: 'legal', runs: spec.runs!, qualifyingBoundary: spec.qualifyingBoundary ?? false };
    case 'noball':
      return { kind: 'noball', batRuns: spec.runs!, qualifyingBoundary: spec.qualifyingBoundary ?? false };
    case 'wide':
      return { kind: 'wide' };
    case 'wicket':
      return { kind: 'wicket', dismissal: spec.dismissal! };
  }
}
