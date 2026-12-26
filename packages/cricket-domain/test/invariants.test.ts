/**
 * Invariant-based tests (V12; catalogue CRIC-002..042, INNI-001..019):
 * domain invariants must hold after every accepted delivery. The
 * invariants are a necessary, not sufficient, oracle (V12): they do not by
 * themselves verify individual scoring rules, which the example tests do.
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  applyCredited,
  invariantViolations,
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

/** Apply a sequence, asserting invariants hold after every accepted delivery
 *  (V12 cadence: after each delivery, not only at the end). */
function driveChecking(state: ReturnType<typeof newMatch>, props: P[]): void {
  let s = state;
  for (const p of props) {
    const r = scoreDelivery(s, p);
    if (!r.ok) continue; // a rejection must leave invariants intact (CRIC-030)
    const v = invariantViolations(r.state);
    expect(v, `invariants broken after ${JSON.stringify(p)}`).toEqual([]);
    s = r.state;
  }
}

describe('invariants hold across supported delivery sequences', () => {
  it('reports a short bowling order as a CRIC-036 violation', () => {
    const state = newMatch();
    const fieldingTeam = state.config.teams[1];
    fieldingTeam.bowlingOrder = fieldingTeam.bowlingOrder.slice(0, -1);
    expect(invariantViolations(state)).toContain('CRIC-036: fielding bowling order length is not 5');
  });

  it('reports an out-of-range over index as a CRIC-007 violation', () => {
    const state = newMatch();
    state.innings.currentOverIndex = 5;
    expect(invariantViolations(state)).toContain('CRIC-007: current-over index inconsistent with the innings count');
  });

  it('a full normal first innings (no wickets, mixed running/boundaries)', () => {
    const props: P[] = [];
    for (let i = 0; i < 30; i++) {
      props.push(i % 3 === 0 ? legal(4, true) : i % 3 === 1 ? legal(1) : legal(0));
    }
    driveChecking(newMatch(), props);
  });

  it('wickets interleaved with runs (all-out at ten wickets)', () => {
    const props: P[] = [];
    // Nine wickets, each followed by a single; the tenth wicket ends the
    // innings all-out, so it is the last accepted delivery (no trailing run).
    for (let w = 0; w < 9; w++) {
      props.push({ kind: 'wicket', dismissal: w % 2 === 0 ? 'bowled' : 'caught' });
      props.push(legal(1));
    }
    props.push({ kind: 'wicket', dismissal: 'bowled' });
    let s = newMatch();
    for (const p of props) {
      const r = scoreDelivery(s, p);
      expect(r.ok).toBe(true);
      expect(invariantViolations(r.state), JSON.stringify(p)).toEqual([]);
      s = r.state;
    }
    expect(s.innings.wickets).toBe(10);
    // No delivery is accepted after all-out.
    const after = scoreDelivery(s, legal(0));
    expect(after.rejection).toBe('innings_complete');
    expect(invariantViolations(after.state)).toEqual([]);
  });

  it('illegal deliveries (wide, no-ball + runs) keep the legal count intact (CRIC-006/010)', () => {
    const s = drive(newMatch(), [
      { kind: 'wide' },
      { kind: 'noball', batRuns: 4, qualifyingBoundary: true },
      legal(2),
      { kind: 'wide' },
      legal(0),
    ]);
    expect(s.innings.legalBalls).toBe(2);
    // extras = 1 wide + 1 no-ball penalty + 1 wide = 3; batters = 4 + 2 = 6.
    expect(s.innings.extras).toBe(3);
    const batterTotal = Object.values(s.innings.batterStats).reduce((a, b) => a + b.runs, 0);
    expect(batterTotal + s.innings.extras).toBe(s.innings.teamRuns); // CRIC-004
  });

  it('a complete chase including a terminal boundary overshoot (K27-style)', () => {
    const { state } = startChase(seqFirst(20));
    const s = drive(state, seqChaseTo(20, 2, 12));
    // A qualifying six from 20 chases 21: needs 1, boundary credits 6 (26/2).
    const r = scoreDelivery(s, legal(6, true));
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(26);
    expect(r.state.result?.type).toBe('wickets');
    expect(invariantViolations(r.state)).toEqual([]);
  });

  it('a complete tie match (K29)', () => {
    const { state } = startChase(seqFirst(30));
    const s = drive(state, seqChaseTo(30, 3, 29));
    const r = scoreDelivery(s, legal(0));
    expect(r.state.result?.type).toBe('tie');
    expect(invariantViolations(r.state)).toEqual([]);
  });

  it('a completed match state keeps its invariants and rejects further deliveries', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(10, 0, 5));
    const r = scoreDelivery(s, legal(1));
    expect(r.state.result).toBeDefined();
    expect(invariantViolations(r.state)).toEqual([]);
    const rejecters: Parameters<typeof scoreDelivery>[1][] = [
      legal(4, true),
      { kind: 'wide' },
      { kind: 'wicket', dismissal: 'lbw' },
    ];
    for (const p of rejecters) {
      const after = scoreDelivery(r.state, p);
      expect(after.ok).toBe(false);
      expect(after.rejection).toBe('match_complete');
      expect(after.state).toBe(r.state);
      expect(invariantViolations(r.state)).toEqual([]);
    }
  });
});

describe('malformed external state is reported, not thrown (ASM-48)', () => {
  it('reports a missing completed-innings array as an INNI-011 violation', () => {
    const state = newMatch();
    const { completedInnings: _completedInnings, ...missingSnapshots } = state;
    expect(invariantViolations(missingSnapshots as typeof state)).toContain(
      'INNI-011: completed-innings snapshots are missing or malformed',
    );
  });

  it('a missing batterStats entry yields a violation instead of a TypeError', () => {
    const s = newMatch();
    const missingUnintroduced = structuredClone(s);
    delete (missingUnintroduced.innings.batterStats as Record<string, unknown>)['A03'];
    expect(() => invariantViolations(missingUnintroduced)).not.toThrow();
    expect(invariantViolations(missingUnintroduced).some((x) => x.includes('A03'))).toBe(true);

    const missingIntroduced = structuredClone(s);
    delete (missingIntroduced.innings.batterStats as Record<string, unknown>)['A01'];
    expect(() => invariantViolations(missingIntroduced)).not.toThrow();
    expect(invariantViolations(missingIntroduced).some((x) => x.includes('A01'))).toBe(true);
  });
});

describe('rejection paths never break invariants (CRIC-030)', () => {
  it('each unsupported/invalid proposal leaves a mid-innings state invariant-clean', () => {
    const s = drive(newMatch(), [legal(2), { kind: 'wide' }]);
    const cases: P[] = [
      { kind: 'bye', runs: 1 } as unknown as P,
      { kind: 'legal', runs: 5 } as unknown as P,
      { kind: 'legal', runs: -1 } as unknown as P,
      { kind: 'noball', batRuns: 1, qualifyingBoundary: true },
      { kind: 'noball', batRuns: 0, qualifyingBoundary: false, dismissal: 'bowled' } as unknown as P,
      { kind: 'wide', dismissal: 'bowled' } as unknown as P,
    ];
    for (const p of cases) {
      const r = scoreDelivery(s, p);
      expect(r.ok, JSON.stringify(p)).toBe(false);
      expect(r.state).toBe(s);
      expect(invariantViolations(s)).toEqual([]);
    }
  });

  it('an invalid credit record is refused by the replay entry point (CRIC-030)', () => {
    const s = newMatch();
    const bad = {
      matchId: 'demo',
      inningsNumber: 1,
      overIndex: 0,
      striker: 'A01',
      bowler: 'B01',
      deliveryType: 'legal',
      legalBall: true,
      teamDelta: 5,
      batterDelta: 2,
      extrasDelta: 1, // 2 + 1 != 5
      qualifier: 'running',
    };
    const r = applyCredited(s, bad as never);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s);
  });
});

describe('deterministic reconstruction of the same sequence (CRIC-032)', () => {
  it('applying the identical proposal sequence twice from the same config gives identical states', () => {
    const seq: P[] = [
      ...firstInningsFixture(12, 1, 30).map((p) => p as P),
    ];
    const s1 = drive(newMatch(), seq);
    const adv1 = advanceInnings(s1);
    const s2 = drive(newMatch(), seq);
    const adv2 = advanceInnings(s2);
    expect(adv1.state).toEqual(adv2.state);
  });
});
