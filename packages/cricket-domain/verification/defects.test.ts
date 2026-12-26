/**
 * WP4 (T16 Pass 2) — documented findings (see VERIFICATION_REPORT.md §4).
 *
 * F1 is now asserted as the intended S02 rejection after ASM-17. F2 remains
 * an informational record of the Option A vocabulary, not a defect.
 */
import { describe, expect, it } from 'vitest';
import {
  createMatchState,
  scoreDelivery,
  type DeliveryProposal,
} from '../src/index.js';
import { drive, legal, makeConfig, wide } from './helpers.js';

const fresh = () => createMatchState(makeConfig());

describe('Finding F1: structurally inconsistent *supported-kind* payloads are rejected', () => {
  it('a wide payload carrying K07-style extra runs is rejected as invalid_delivery', () => {
    const s = drive(fresh(), legal(1));
    const before = structuredClone(s);
    const smuggled = { kind: 'wide', runs: 4, qualifyingBoundary: true } as unknown as DeliveryProposal;
    const r = scoreDelivery(s, smuggled);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it('the same payload from the generator is impossible — the gap was boundary-only', () => {
    expect(wide()).toEqual({ kind: 'wide' });
  });

  it('a no-ball payload with an out-of-vocabulary byes field is rejected as invalid_delivery', () => {
    const s = drive(fresh(), legal(1));
    const before = structuredClone(s);
    const smuggled = { kind: 'noball', batRuns: 0, qualifyingBoundary: false, byes: 2 } as unknown as DeliveryProposal;
    const r = scoreDelivery(s, smuggled);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });
});

describe('Finding F2 (informational): the 18-atomic vocabulary has no wide+no-ball combined atom', () => {
  it('K06 (wide superseded by no-ball) is classified Defer-optional-B and rejected only by virtue of being out-of-vocabulary', () => {
    const r = scoreDelivery(drive(fresh(), legal(0)), { kind: 'combined_wide_noball' } as unknown as DeliveryProposal);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('unsupported_delivery');
    // This is the *correct baseline* behavior (K06 is Defer — optional B);
    // the finding is only that the rejection reason is "unsupported" rather
    // than "invalid", because the combined outcome has no supported kind to
    // attach to. Recorded so Pass 3 does not "fix" it into a product change.
  });
});
