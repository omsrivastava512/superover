/**
 * WP4 (T16 Pass 2) — documented findings (see VERIFICATION_REPORT.md §4).
 *
 * These tests intentionally assert *current* behavior at the boundary, so
 * the suite documents the findings reproducibly and, after a scoped
 * remediation grant, can be flipped to assert the intended rejection with a
 * one-line edit. They are NOT assertions that the current behavior is
 * approved — see the report's severity classification.
 */
import { describe, expect, it } from 'vitest';
import {
  createMatchState,
  scoreDelivery,
  type DeliveryProposal,
} from '../src/index.js';
import { drive, legal, makeConfig, wide } from './helpers.js';

const fresh = () => createMatchState(makeConfig());

describe('Finding F1 (minor): structurally inconsistent *supported-kind* payloads are accepted, not rejected', () => {
  // S02 requires the scorer to reject "unsupported or invalid input" such as
  // "a no-ball hitting the stumps adjudicated as no dismissal is supported"
  // vs. K14 (no-ball + dismissal → invalid, rejected ✓ — covered in
  // examples.test.ts). But the *wide* kind carries no runs/boundary fields
  // in the contract; a payload that smuggles K07-style "wide-to-boundary"
  // extras behind a supported kind is silently ignored, not rejected:
  it('a wide payload carrying K07-style extra runs is scored as a plain wide (extras silently dropped)', () => {
    const s = drive(fresh(), legal(1));
    const smuggled = { kind: 'wide', runs: 4, qualifyingBoundary: true } as unknown as DeliveryProposal;
    const r = scoreDelivery(s, smuggled);
    // CURRENT behavior (finding): accepted; only the 1-wide extra is credited.
    expect(r.ok).toBe(true);
    expect(r.facts!.delivery.extrasDelta).toBe(1);
    expect(r.facts!.delivery.teamDelta).toBe(1);
  });

  it('the same payload from the generator is impossible — the gap is boundary-only', () => {
    // The generator's 18-atomic vocabulary (CRIC-026) can never produce a
    // wide with runs; the gap matters only for the scorer's own boundary,
    // which S02 says validates "independently of the generator".
    expect(wide()).toEqual({ kind: 'wide' });
  });

  it('a no-ball payload with an out-of-vocabulary byes field is accepted as a plain no-ball', () => {
    const s = drive(fresh(), legal(1));
    const smuggled = { kind: 'noball', batRuns: 0, qualifyingBoundary: false, byes: 2 } as unknown as DeliveryProposal;
    const r = scoreDelivery(s, smuggled);
    expect(r.ok).toBe(true);
    expect(r.facts!.delivery.teamDelta).toBe(1);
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
