/**
 * Deterministic replay + integrity verification (T15, S12, S13; REPL-023).
 *
 * `replay` reconstructs the authoritative state from a config and its
 * canonical credited history via the shared credit path; `verifyReplay`
 * compares the reconstruction against the live state field by field.
 * Adversarial histories (duplicate / missing / out-of-order records) must be
 * reported as a discrepancy, never passed as a successful match.
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  createMatchState,
  replay,
  scoreDelivery,
  verifyReplay,
} from '../src/index.js';
import { makeConfig, seqFirst } from './helpers.js';
import type {
  CreditedDelivery,
  DeliveryProposal,
  MatchState,
  TransitionResult,
} from '../src/index.js';

const legal = (runs: 0 | 1 | 2 | 3 | 4 | 6, q = false): DeliveryProposal => ({
  kind: 'legal',
  runs,
  qualifyingBoundary: q,
});

/** Drive a complete match live, collecting the canonical credited records
 *  from every accepted delivery (the persisted history a replay would use). */
function driveFullMatch(
  firstInnings: readonly DeliveryProposal[],
  chase: readonly DeliveryProposal[],
  matchId = 'replay1',
): { config: MatchState['config']; credits: CreditedDelivery[]; state: MatchState } {
  const config = makeConfig(matchId);
  let s = createMatchState(config);
  const credits: CreditedDelivery[] = [];
  const collect = (r: TransitionResult): MatchState => {
    if (!r.ok) throw new Error(`drive failed: ${r.rejection}`);
    credits.push(r.facts!.delivery);
    return r.state;
  };
  for (const p of firstInnings) s = collect(scoreDelivery(s, p));
  const adv = advanceInnings(s);
  if (!adv.ok) throw new Error(`advanceInnings failed: ${adv.rejection}`);
  s = adv.state;
  for (const p of chase) s = collect(scoreDelivery(s, p));
  return { config, credits, state: s };
}

/** A first-innings sequence + chase that reaches the target, ending the
 *  match (target = first-innings total + 1). */
const FIRST = seqFirst(10); // target 11
const CHASE: DeliveryProposal[] = [
  // 4 + 2 + 2 + 2 = 10 after four legal balls; the final single takes the
  // total to exactly 11 (target), so the chase is reached on the last ball.
  legal(4, true),
  legal(2),
  legal(2),
  legal(2),
  legal(1), // 11/0 -> chase reached, match ends
];

describe('replay reconstructs the live state (T15, CRIC-032)', () => {
  it('replay(config, credits) ends in a state equal to the live-driven state', () => {
    const { config, credits, state } = driveFullMatch(FIRST, CHASE);
    expect(state.result).toBeDefined();
    const out = replay(config, credits);
    expect(out.ok).toBe(true);
    expect(out.applied).toBe(credits.length);
    expect(out.state).toEqual(state);
  });

  it('verifyReplay passes field-by-field on the authoritative history', () => {
    const { config, credits, state } = driveFullMatch(FIRST, CHASE, 'verify1');
    const v = verifyReplay(config, credits, state);
    expect(v.verified).toBe(true);
    expect(v.discrepancy).toBeUndefined();
    expect(v.checksRun).toBeGreaterThan(0);
  });

  it('replay is a pure function of (config, history): no RNG, no double-adjudication (S12)', () => {
    const { config, credits } = driveFullMatch(FIRST, CHASE, 'pur1');
    const a = replay(config, credits);
    const b = replay(config, credits);
    expect(a.state).toEqual(b.state);
    expect(a.ok).toBe(true);
  });
});

describe('adversarial histories are reported, never passed (REPL-023)', () => {
  it('a duplicated sequenced record is rejected', () => {
    const { config, credits } = driveFullMatch(FIRST, CHASE, 'dup1');
    const seqed = credits.map((c, i) => ({ ...c, seq: i + 1 }));
    const k = Math.floor(seqed.length / 2);
    const mutated = [...seqed.slice(0, k + 1), seqed[k]!, ...seqed.slice(k + 1)];
    const out = replay(config, mutated);
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toMatch(/seq .* not contiguous/);
    // And verifyReplay must not call this a verified match.
    expect(verifyReplay(config, mutated, out.state).verified).toBe(false);
  });

  it('a missing sequenced record is rejected', () => {
    const { config, credits } = driveFullMatch(FIRST, CHASE, 'miss1');
    const seqed = credits.map((c, i) => ({ ...c, seq: i + 1 }));
    const k = Math.floor(seqed.length / 2);
    const mutated = seqed.filter((_, i) => i !== k);
    const out = replay(config, mutated);
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toMatch(/seq .* not contiguous/);
  });

  it('an out-of-order pair of sequenced records is rejected', () => {
    const { config, credits } = driveFullMatch(FIRST, CHASE, 'ooo1');
    const seqed = credits.map((c, i) => ({ ...c, seq: i + 1 }));
    const k = 3;
    const mutated = seqed.slice();
    const tmp = mutated[k]!;
    mutated[k] = mutated[k + 1]!;
    mutated[k + 1] = tmp;
    const out = replay(config, mutated);
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toMatch(/seq .* not contiguous/);
  });

  it('a history longer than the match (a repeated credit after completion) is rejected, not passed', () => {
    // No seq on the records: the backstop for a malformed authoritative
    // history is the checkpoint comparison — an appended record after the
    // match is complete is a scorer rejection, so the replay halts and
    // reports rather than presenting the match as reconstructed.
    const { config, credits, state } = driveFullMatch(FIRST, CHASE, 'noseq1');
    const mutated: CreditedDelivery[] = [...credits, { ...credits[0]! }];
    const out = replay(config, mutated);
    // The appended innings-1 record cannot follow the completed innings-2
    // state: it halts (attribution or terminal mismatch), reported, never
    // passed as a successful match.
    expect(out.ok).toBe(false);
    expect(out.discrepancy).toBeTruthy();
    // The unmutated authoritative history still verifies against the live
    // checkpoint, so the failure is attributable to the mutation.
    expect(verifyReplay(config, credits, state).verified).toBe(true);
    // And the mutated history is NOT verified against the live state.
    expect(verifyReplay(config, mutated, state).verified).toBe(false);
  });
});
