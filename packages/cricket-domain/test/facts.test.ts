/**
 * Closure-fact tests (S10, S13, D09; catalogue PRED-009/011/021, INNI-016):
 * every started over produces exactly one settlement-triggering closure with
 * actual runs including extras; coincident innings/match terminations do not
 * emit a second closure; completed innings are preserved before the next
 * innings is initialized.
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  scoreDelivery,
} from '../src/index.js';
import {
  drive,
  firstInningsFixture,
  newMatch,
  seqChaseTo,
  seqFirst,
  startChase,
} from './helpers.js';

type P = Parameters<typeof scoreDelivery>[1];
const legal = (runs: 0 | 1 | 2 | 3 | 4 | 6, q = false): P => ({
  kind: 'legal',
  runs,
  qualifyingBoundary: q,
});

/** Drive every delivery but the last, then score the last so its closure
 *  facts (and the terminal state) can be asserted. */
function lastDeliveryFacts(props: P[]) {
  let s = newMatch();
  for (let i = 0; i < props.length - 1; i++) s = scoreDelivery(s, props[i]!).state;
  return scoreDelivery(s, props[props.length - 1]!);
}

/** Score a fresh match through `i` inclusive and return ball `i`'s result
 *  (used to assert a closure has *not* fired yet on a mid-over ball). */
function factsOfBall(props: P[], i: number) {
  let s = newMatch();
  for (let j = 0; j < i; j++) s = scoreDelivery(s, props[j]!).state;
  return scoreDelivery(s, props[i]!);
}

describe('one closure per started over (S13, D09)', () => {
  it('a normally completed over closes once with its credited runs including extras (K20)', () => {
    // K20 over: 1, 4, wide, wicket, 0, 2, 6 = 14 total. The wide is a
    // non-legal ball, so the over reaches its sixth *legal* delivery only on
    // the last ball, which is where the single closure is emitted.
    const over: P[] = [
      legal(1),
      legal(4, true),
      { kind: 'wide' },
      { kind: 'wicket', dismissal: 'bowled' },
      legal(0),
      legal(2),
      legal(6, true),
    ];
    // No closure until the over's sixth legal ball (PRED-021: six legal
    // deliveries, not six events — the wide is one of the seven events).
    for (let i = 0; i < over.length - 1; i++) {
      expect(factsOfBall(over, i).facts!.over, JSON.stringify(over[i])).toBeNull();
    }
    const r = lastDeliveryFacts(over);
    expect(r.facts!.over).toEqual({
      overIndex: 0,
      kind: 'completed',
      actualRuns: 14,
      legalBalls: 6,
    });
  });

  it('a started over that closes early (all-out) still closes once with actual runs (K24/D09)', () => {
    // Ten wickets on ball 15: over 2 (the 13th-15th legal balls) is closed
    // early. Over 2's two earlier legal balls were wickets (0 runs); its
    // non-wicket ball scored one; the tenth wicket adds 0. So the closure
    // carries actualRuns 1 over 3 legal balls.
    const all: P[] = [...firstInningsFixture(21, 9, 14), { kind: 'wicket', dismissal: 'bowled' }];
    const r = lastDeliveryFacts(all);
    expect(r.ok).toBe(true);
    expect(r.facts!.over).toEqual({
      overIndex: 2,
      kind: 'early_closed',
      actualRuns: 1,
      legalBalls: 3,
    });
    // The innings closure is emitted once, on the same delivery (S13: no
    // second closure when innings termination coincides).
    expect(r.facts!.innings).toMatchObject({
      inningsNumber: 1,
      teamRuns: 21,
      wickets: 10,
      legalBalls: 15,
      reason: 'all_out',
    });
    expect(r.state.innings.teamRuns).toBe(21);
  });

  it('a wide on the first delivery of a chase closes the over with one run, not a void (INNI-018/S13)', () => {
    const { state } = startChase(seqFirst(0));
    const r = scoreDelivery(state, { kind: 'wide' });
    expect(r.facts!.over).toEqual({
      overIndex: 0,
      kind: 'early_closed',
      actualRuns: 1,
      legalBalls: 0,
    });
    // The over had started (it has a credited delivery) even though zero
    // legal balls were bowled in it.
  });
});

describe('coincident checkpoints emit one closure, not two (S13, INNI-016)', () => {
  it('the sixth legal ball of the first chase over that wins the chase: one over closure, one innings closure, one match closure', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(10, 0, 5));
    const r = scoreDelivery(s, legal(1));
    expect(r.facts!.over?.kind).toBe('completed');
    expect(r.facts!.over?.actualRuns).toBe(11);
    expect(r.facts!.innings?.reason).toBe('chase_reached');
    expect(r.facts!.match?.result).toEqual({
      type: 'wickets',
      winner: 1,
      margin: 10,
    });
    // Exactly one closure object per boundary; they are distinct facts, not
    // duplicated over closures.
    expect(r.facts!.over?.overIndex).toBe(0);
  });

  it('the 30th ball ending the first innings at the over limit emits an over + innings closure', () => {
    const seq = seqFirst(12);
    const r = lastDeliveryFacts(seq);
    expect(r.facts!.over).toEqual({
      overIndex: 4,
      kind: 'completed',
      actualRuns: 0, // seqFirst(12) places the 12 runs in the first two balls
      legalBalls: 6,
    });
    expect(r.facts!.innings?.reason).toBe('over_limit');
    expect(r.facts!.match).toBeNull();
    // The terminal snapshot is preserved before the next innings starts.
    const adv = advanceInnings(r.state);
    expect(adv.ok).toBe(true);
    expect(adv.state.completedInnings[0]!.teamRuns).toBe(12);
    expect(adv.state.innings.target).toBe(13);
  });
});

describe('completed-innings snapshots (S09/S13)', () => {
  it('advancing to innings 2 preserves the innings-1 facts and sets the target', () => {
    const s = drive(newMatch(), seqFirst(7));
    const adv = advanceInnings(s);
    expect(adv.ok).toBe(true);
    expect(adv.state.inningsNumber).toBe(2);
    expect(adv.state.battingTeam).toBe(1);
    expect(adv.state.innings.target).toBe(8);
    expect(adv.state.completedInnings).toHaveLength(1);
    // The preserved snapshot is the *terminal* state, not a live object.
    expect(adv.state.completedInnings[0]).toMatchObject({
      teamRuns: 7,
      legalBalls: 30,
      reason: 'over_limit',
      inningsNumber: 1,
      battingTeam: 0,
    });
  });

  it('advanceInnings is refused on a not-yet-complete innings or a finished match', () => {
    const s = drive(newMatch(), [legal(1), legal(1)]);
    expect(advanceInnings(s).rejection).toBe('innings_not_complete');
    const full = drive(newMatch(), seqFirst(5));
    const adv = advanceInnings(full);
    expect(adv.ok).toBe(true);
    // Now at innings 2: advancing again is refused.
    expect(advanceInnings(adv.state).rejection).toBe('not_first_innings');
    // A completed match:
    const { state } = startChase(seqFirst(0));
    const r = scoreDelivery(state, { kind: 'wide' });
    expect(r.state.result).toBeDefined();
    expect(advanceInnings(r.state).rejection).toBe('match_complete');
  });
});
