/**
 * Example-based tests: the registry's K-matrix (K01–K35) Live cases plus the
 * S12/INNI terminal witnesses. Expectations are transcribed from the decision
 * registry / edge-case matrix (and its S12 decision witnesses), not from the
 * implementation (V12).
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  createMatchState,
  displayOvers,
  displayRunRate,
  invariantViolations,
  replay,
  scoreDelivery,
} from '../src/index.js';
import {
  drive,
  firstInningsFixture,
  makeConfig,
  newMatch,
  seqChaseTo,
  seqFirst,
  startChase,
} from './helpers.js';

type P = Parameters<typeof scoreDelivery>[1];
const legal = (runs: 0 | 1 | 2 | 3 | 4 | 6, qualifyingBoundary = false): P => ({
  kind: 'legal',
  runs,
  qualifyingBoundary,
});

describe('K-matrix delivery and scoring cases', () => {
  it('K01 — opening wide: 1/0, 0.0 overs, rate unavailable, striker unchanged', () => {
    const r = scoreDelivery(newMatch(), { kind: 'wide' });
    expect(r.ok).toBe(true);
    const s = r.state;
    expect(s.innings.teamRuns).toBe(1);
    expect(s.innings.wickets).toBe(0);
    expect(s.innings.legalBalls).toBe(0);
    expect(displayOvers(s.innings.legalBalls)).toBe('0.0');
    expect(displayRunRate(s.innings)).toBeNull();
    expect(s.innings.striker).toBe('A01');
    expect(r.facts!.delivery.legalBall).toBe(false);
  });

  it('K02 — wide then legal dot: two deliveries, one legal ball, rate 6', () => {
    const s = drive(newMatch(), [{ kind: 'wide' }, legal(0)]);
    expect(s.innings.teamRuns).toBe(1);
    expect(s.innings.legalBalls).toBe(1);
    expect(displayRunRate(s.innings)).toBe('6');
  });

  it('K03 — no-ball, no runs: 1/0, striker unchanged, no legal ball', () => {
    const r = scoreDelivery(newMatch(), { kind: 'noball', batRuns: 0, qualifyingBoundary: false });
    expect(r.ok).toBe(true);
    const s = r.state;
    expect(s.innings.teamRuns).toBe(1);
    expect(s.innings.legalBalls).toBe(0);
    expect(s.innings.striker).toBe('A01');
    expect(s.innings.extras).toBe(1);
  });

  it('K04 — no-ball hit for four: 5/0 team, 4 to the striker, 1 extra, 0 legal balls', () => {
    const r = scoreDelivery(newMatch(), { kind: 'noball', batRuns: 4, qualifyingBoundary: true });
    expect(r.ok).toBe(true);
    const s = r.state;
    expect(s.innings.teamRuns).toBe(5);
    expect(s.innings.batterStats['A01']!.runs).toBe(4);
    expect(s.innings.extras).toBe(1);
    expect(s.innings.legalBalls).toBe(0);
    expect(s.innings.striker).toBe('A01');
    expect(r.facts!.delivery).toMatchObject({
      deliveryType: 'noball',
      teamDelta: 5,
      batterDelta: 4,
      extrasDelta: 1,
      legalBall: false,
      qualifier: 'boundary',
    });
  });

  it('K05 — no-ball plus one completed single: 2/0, strike swapped despite the even team increment', () => {
    const r = scoreDelivery(newMatch(), { kind: 'noball', batRuns: 1, qualifyingBoundary: false });
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(2);
    expect(r.state.innings.striker).toBe('A02');
    expect(r.state.innings.nonStriker).toBe('A01');
  });

  it('K13 — no-ball hits the stumps, adjudicated no dismissal: 1/0, no wicket, no replacement', () => {
    const r = scoreDelivery(newMatch(), { kind: 'noball', batRuns: 0, qualifyingBoundary: false });
    expect(r.ok).toBe(true);
    const s = r.state;
    expect(s.innings.wickets).toBe(0);
    expect(s.innings.teamRuns).toBe(1);
    expect(r.facts!.delivery.dismissal).toBeUndefined();
  });

  it('K14 — a no-ball with a confirmed bowled dismissal is rejected before any state change', () => {
    const s = newMatch();
    const before = structuredClone(s);
    const r = scoreDelivery(
      s,
      { kind: 'noball', batRuns: 0, qualifyingBoundary: false, dismissal: 'bowled' } as unknown as P,
    );
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it('K12 — legal bowled: wicket, replacement comes in, new batter faces (C faces, B remains)', () => {
    const r = scoreDelivery(newMatch(), { kind: 'wicket', dismissal: 'bowled' });
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.wickets).toBe(1);
    expect(st.innings.teamRuns).toBe(0);
    expect(st.innings.striker).toBe('A03');
    expect(st.innings.nonStriker).toBe('A02');
    expect(st.innings.batterStats['A01']!.dismissed).toBe(true);
    expect(st.innings.nextBatterIndex).toBe(3);
  });

  it('K15 — legal four then six: 10/0, two legal balls, striker on 10, rate 30, no rotation', () => {
    const s = drive(newMatch(), [legal(4, true), legal(6, true)]);
    expect(s.innings.teamRuns).toBe(10);
    expect(s.innings.legalBalls).toBe(2);
    expect(s.innings.batterStats['A01']!.runs).toBe(10);
    expect(displayRunRate(s.innings)).toBe('30');
    expect(s.innings.striker).toBe('A01');
  });

  it('K16 — 4/0 after five balls, single: running and end-change cancel, A faces the next over', () => {
    let s = drive(newMatch(), firstInningsFixture(4, 0, 5));
    expect(s.innings.teamRuns).toBe(4);
    const r = scoreDelivery(s, legal(1));
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.teamRuns).toBe(5);
    expect(st.innings.legalBalls).toBe(6);
    expect(r.facts!.over).toEqual({
      overIndex: 0,
      kind: 'completed',
      actualRuns: 5,
      legalBalls: 6,
    });
    expect(st.innings.striker).toBe('A01');
    expect(st.innings.currentOverIndex).toBe(1);
    expect(st.innings.currentOverLegalBalls).toBe(0);
  });

  it('K17 — 5/0 after five balls, wide then dot: 6/0 over the six legal balls', () => {
    // Registry K17: "5/0 after 5, wide then dot … after dot, settle 6-10, B
    // faces." 5 runs off five balls requires an ODD number of odd running
    // runs, so the ends have swapped an odd number of times and B (A02)
    // faces the wide. The wide adds one extra (no swap); the dot is the 6th
    // legal ball, so the S03 over-end rotation then swaps the ends again,
    // putting A (A01) on strike for the next over.
    let s = drive(newMatch(), firstInningsFixture(5, 0, 5));
    expect(s.innings.striker).toBe('A02'); // B faces the wide
    s = drive(s, [{ kind: 'wide' }, legal(0)]);
    expect(s.innings.teamRuns).toBe(6);
    expect(s.innings.legalBalls).toBe(6);
    // S03 over-end rotation: after the 6th legal ball the ends change, so A
    // faces the next over. The registry K17 row now matches that rule.
    expect(s.innings.striker).toBe('A01');
  });

  it('K18 — 10/0 after five balls, no-ball then legal bowled: 11/1, B faces next, C at the other end', () => {
    let s = drive(newMatch(), firstInningsFixture(10, 0, 5));
    s = drive(s, [{ kind: 'noball', batRuns: 0, qualifyingBoundary: false }]);
    expect(s.innings.teamRuns).toBe(11);
    expect(s.innings.legalBalls).toBe(5);
    const r = scoreDelivery(s, { kind: 'wicket', dismissal: 'bowled' });
    expect(r.ok).toBe(true);
    const st = r.state;
    // Wicket on ball six: A03 comes in at strike, A02 remains; the over-end
    // rotation then puts B on strike, C at the other end (K18).
    expect(st.innings.striker).toBe('A02');
    expect(st.innings.nonStriker).toBe('A03');
    expect(st.innings.wickets).toBe(1);
    expect(r.facts!.over?.kind).toBe('completed');
  });

  it('K19 — 14/1 after six balls, legal dot: the seventh legal ball starts over 2, rate 12', () => {
    const s = drive(
      newMatch(),
      [
        legal(1),
        legal(4, true),
        { kind: 'wide' },
        { kind: 'wicket', dismissal: 'bowled' },
        legal(0),
        legal(2),
        legal(6, true),
      ],
    );
    expect(s.innings.teamRuns).toBe(14);
    expect(s.innings.legalBalls).toBe(6);
    const r = scoreDelivery(s, legal(0));
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.teamRuns).toBe(14);
    expect(st.innings.legalBalls).toBe(7);
    expect(displayOvers(st.innings.legalBalls)).toBe('1.1');
    expect(displayRunRate(st.innings)).toBe('12');
    expect(st.innings.currentOverIndex).toBe(1);
  });
});

describe('K-matrix whole-over and finish cases', () => {
  it('K20 — single, four, wide, bowled, dot, two, six: seven rows, six legal balls, 14/1, A03 leads with 8', () => {
    const s = drive(
      newMatch(),
      [
        legal(1),
        legal(4, true),
        { kind: 'wide' },
        { kind: 'wicket', dismissal: 'bowled' },
        legal(0),
        legal(2),
        legal(6, true),
      ],
    );
    expect(s.innings.teamRuns).toBe(14);
    expect(s.innings.wickets).toBe(1);
    expect(s.innings.legalBalls).toBe(6);
    expect(s.innings.extras).toBe(1);
    // K20 trace: A01 single (ends swap -> A02 faces), A02 four, wide, A02
    // bowled (A03 comes in), A03 dot, A03 two, A03 six. So the per-batter
    // totals are A01 = 1, A02 = 4, A03 = 8; extras = 1 (the wide).
    expect(s.innings.batterStats['A01']!.runs).toBe(1);
    expect(s.innings.batterStats['A02']!.runs).toBe(4);
    expect(s.innings.batterStats['A03']!.runs).toBe(8);
    // Team runs decompose into batter runs + extras (CRIC-004).
    const batterTotal = Object.values(s.innings.batterStats).reduce((a, b) => a + b.runs, 0);
    expect(batterTotal + s.innings.extras).toBe(s.innings.teamRuns);
  });

  it('K22 — 0,1,0,0,0,1: 2/0 over six legal balls, rate 2', () => {
    const s = drive(newMatch(), [legal(0), legal(1), legal(0), legal(0), legal(0), legal(1)]);
    expect(s.innings.teamRuns).toBe(2);
    expect(s.innings.legalBalls).toBe(6);
    expect(displayRunRate(s.innings)).toBe('2');
  });

  it('K23 — first innings 10/2 after 29 legal balls, dot: over limit, chase target 11', () => {
    const s = drive(newMatch(), [...firstInningsFixture(10, 2, 29), legal(0)]);
    expect(s.innings.legalBalls).toBe(30);
    // No delivery is accepted once the innings is complete.
    const rejected = scoreDelivery(s, legal(0));
    expect(rejected.rejection).toBe('innings_complete');
    const adv = advanceInnings(s);
    expect(adv.ok).toBe(true);
    expect(adv.state.inningsNumber).toBe(2);
    expect(adv.state.battingTeam).toBe(1);
    expect(adv.state.innings.target).toBe(11);
    expect(adv.state.completedInnings[0]).toMatchObject({
      teamRuns: 10,
      wickets: 2,
      legalBalls: 30,
      reason: 'over_limit',
    });
  });

  it('K24 — first innings 21/9 after 14 legal balls, tenth wicket: all out, target 22', () => {
    const s = drive(newMatch(), [
      ...firstInningsFixture(21, 9, 14),
      { kind: 'wicket', dismissal: 'bowled' },
    ]);
    expect(s.innings.wickets).toBe(10);
    expect(s.innings.legalBalls).toBe(15);
    const adv = advanceInnings(s);
    expect(adv.ok).toBe(true);
    expect(adv.state.innings.target).toBe(22);
    expect(adv.state.completedInnings[0]!.reason).toBe('all_out');
  });

  it('K25 — target 11, 10/0 after four legal balls, winning wide: 11/0 at 0.4, no further ball', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(10, 0, 4));
    const r = scoreDelivery(s, { kind: 'wide' });
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.teamRuns).toBe(11);
    expect(st.innings.legalBalls).toBe(4);
    expect(displayOvers(st.innings.legalBalls)).toBe('0.4');
    expect(st.result?.type).toBe('wickets');
    // The started over (over 0) is closed early with its actual runs so far:
    // the ten chase runs plus the winning wide = 11 (D09), not just the wide.
    // The wide adds one actual run and no legal ball, so the over still has
    // its four legal balls but is closed early by the successful chase.
    expect(r.facts!.over).toEqual({
      overIndex: 0,
      kind: 'early_closed',
      actualRuns: 11,
      legalBalls: 4,
    });
    // No delivery after the match (INNI-007).
    const after = scoreDelivery(st, legal(0));
    expect(after.rejection).toBe('match_complete');
  });

  it('K26 — target 11, 10/0 after four legal balls, no-ball with a hit: the penalty alone wins', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(10, 0, 4));
    const r = scoreDelivery(s, { kind: 'noball', batRuns: 6, qualifyingBoundary: true });
    expect(r.ok).toBe(true);
    const st = r.state;
    // Only the no-ball penalty is credited; the post-result bat action is not.
    expect(st.innings.teamRuns).toBe(11);
    expect(r.facts!.delivery.batterDelta).toBe(0);
    expect(st.result?.type).toBe('wickets');
    expect(st.innings.legalBalls).toBe(4);
  });

  it('K27 — target 11, 9/0 after three legal balls, qualifying four: the full boundary is credited (13/0)', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(9, 0, 3));
    const r = scoreDelivery(s, legal(4, true));
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(13);
    expect(r.facts!.delivery.batterDelta).toBe(4);
    expect(r.state.result?.type).toBe('wickets');
  });

  it('K28 — target 11, 10/0 after five legal balls, single: chase and over complete together', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(10, 0, 5));
    const r = scoreDelivery(s, legal(1));
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.teamRuns).toBe(11);
    expect(st.innings.legalBalls).toBe(6);
    // The over closed normally even as the match ended (K28, INNI-016):
    // exactly one settlement-triggering closure, not two.
    expect(r.facts!.over).toEqual({
      overIndex: 0,
      kind: 'completed',
      actualRuns: 11,
      legalBalls: 6,
    });
    expect(r.facts!.innings?.reason).toBe('chase_reached');
    expect(st.result?.type).toBe('wickets');
  });

  it('K29 — target 31, 30/3 after 29 legal balls, final dot: a tie with no tie-break', () => {
    const { state } = startChase(seqFirst(30));
    const s = drive(state, seqChaseTo(30, 3, 29));
    const r = scoreDelivery(s, legal(0));
    expect(r.ok).toBe(true);
    expect(r.state.result?.type).toBe('tie');
    expect(r.facts!.match).toEqual({
      result: { type: 'tie' },
      innings1Runs: 30,
      innings2Runs: 30,
    });
    expect(r.facts!.innings?.reason).toBe('over_limit');
  });

  it('K30 — target 31, 29/3 after 29 legal balls, final dot: first side wins by one run', () => {
    const { state } = startChase(seqFirst(30));
    const s = drive(state, seqChaseTo(29, 3, 29));
    const r = scoreDelivery(s, legal(0));
    expect(r.ok).toBe(true);
    expect(r.state.result).toEqual({ type: 'runs', winner: 0, margin: 1 });
    expect(r.facts!.match?.innings1Runs).toBe(30);
    expect(r.facts!.match?.innings2Runs).toBe(29);
  });

  it('K31 — legal LBW: 0/1, the new batter faces unless the over or innings ends', () => {
    const r = scoreDelivery(newMatch(), { kind: 'wicket', dismissal: 'lbw' });
    expect(r.ok).toBe(true);
    expect(r.state.innings.wickets).toBe(1);
    expect(r.state.innings.striker).toBe('A03');
  });

  it('K34 — clean legal catch: 0/1 on ball one; on ball six the survivor faces the next over', () => {
    const first = scoreDelivery(newMatch(), { kind: 'wicket', dismissal: 'caught' });
    expect(first.ok).toBe(true);
    expect(first.state.innings.wickets).toBe(1);
    expect(first.state.innings.teamRuns).toBe(0);
    expect(first.state.innings.legalBalls).toBe(1);
    // Ball one: the new batter faces; the surviving opener stays at the other end.
    expect(first.state.innings.striker).toBe('A03');
    expect(first.state.innings.nonStriker).toBe('A02');

    const s = drive(newMatch(), [legal(0), legal(0), legal(0), legal(0), legal(0)]);
    const r = scoreDelivery(s, { kind: 'wicket', dismissal: 'caught' });
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.wickets).toBe(1);
    // Wicket on the sixth ball: A03 comes in, then the over-end rotation puts
    // the survivor A02 on strike for the next over (K34 repeat).
    expect(st.innings.striker).toBe('A02');
    expect(st.innings.nonStriker).toBe('A03');
  });
});

describe('INNI terminal witnesses', () => {
  it('INNI-018 — first delivery of the chase is a plain winning wide: 1/0 at 0.0, rate unavailable', () => {
    const { state } = startChase(seqFirst(0));
    const r = scoreDelivery(state, { kind: 'wide' });
    expect(r.ok).toBe(true);
    const st = r.state;
    expect(st.innings.teamRuns).toBe(1);
    expect(st.innings.legalBalls).toBe(0);
    expect(displayRunRate(st.innings)).toBeNull();
    expect(st.result?.type).toBe('wickets');
    // The started over is closed early with its one actual run, not void.
    expect(r.facts!.over).toEqual({
      overIndex: 0,
      kind: 'early_closed',
      actualRuns: 1,
      legalBalls: 0,
    });
  });

  it('INNI-019 — tenth wicket on the 30th legal ball: no replacement batter is fetched', () => {
    const s = drive(newMatch(), [
      ...firstInningsFixture(9, 9, 29),
      { kind: 'wicket', dismissal: 'bowled' },
    ]);
    expect(s.innings.wickets).toBe(10);
    expect(s.innings.legalBalls).toBe(30);
    const rejected = scoreDelivery(s, legal(0));
    expect(rejected.rejection).toBe('innings_complete');
    const adv = advanceInnings(s);
    expect(adv.ok).toBe(true);
    expect(adv.state.completedInnings[0]!.reason).toBe('all_out');
  });

  it('S12 witness — proposed three running runs with one needed credits only the winning single', () => {
    const { state } = startChase(seqFirst(10));
    const s = drive(state, seqChaseTo(10, 0, 4));
    const r = scoreDelivery(s, legal(3));
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(11);
    expect(r.facts!.delivery.batterDelta).toBe(1);
    expect(r.state.result?.type).toBe('wickets');
  });
});

describe('rejection and immutability', () => {
  it('rejects an unsupported outcome (a bye payload) with the state unchanged (CRIC-027)', () => {
    const s = newMatch();
    const before = structuredClone(s);
    const r = scoreDelivery(s, { kind: 'bye', runs: 1 } as unknown as P);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('unsupported_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it('rejects an invalid legal run count (5) before any state change', () => {
    const s = newMatch();
    const before = structuredClone(s);
    const r = scoreDelivery(s, { kind: 'legal', runs: 5 } as unknown as P);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s);
    expect(s).toEqual(before);
  });

  it('rejects a non-boundary no-ball four or six (later S14 exclusion)', () => {
    const s = newMatch();
    for (const batRuns of [4, 6] as const) {
      const r = scoreDelivery(s, { kind: 'noball', batRuns, qualifyingBoundary: false });
      expect(r.ok).toBe(false);
      expect(r.rejection).toBe('invalid_delivery');
      expect(r.state).toBe(s);
    }
  });

  it('rejects a no-ball with a qualifyingBoundary flag on bat runs below four', () => {
    const s = newMatch();
    const before = structuredClone(s);
    const r = scoreDelivery(s, { kind: 'noball', batRuns: 1, qualifyingBoundary: true });
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it.each([
    ['K06 combined wide/no-ball', { kind: 'combined_wide_noball' }],
    ['K07 wide to the boundary', { kind: 'wide_boundary', runs: 4 }],
    ['K08 bye', { kind: 'bye', runs: 1 }],
    ['K09 leg-bye', { kind: 'legbye', runs: 2 }],
    ['K10 raw pad/attempted-run adjudication', { kind: 'disallowed_legbye' }],
    ['K11 no-ball plus byes', { kind: 'noball_with_byes', byes: 2 }],
    ['K21 bye in a mixed over', { kind: 'bye', runs: 1 }],
    ['K32 run-out', { kind: 'runout' }],
    ['K33 stumping', { kind: 'stumping' }],
    ['K35 dead ball', { kind: 'deadball' }],
  ] as const)('Option A baseline rejects %s with the state unchanged', (_, p) => {
    const s = newMatch();
    const before = structuredClone(s);
    const r = scoreDelivery(s, p as unknown as P);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('unsupported_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it('rejects extra fields on every supported proposal kind (S02, ASM-17)', () => {
    const s = newMatch();
    const before = structuredClone(s);
    const cases: P[] = [
      { kind: 'legal', runs: 1, qualifyingBoundary: false, byes: 1 } as unknown as P,
      { kind: 'wide', runs: 4, qualifyingBoundary: true } as unknown as P,
      { kind: 'noball', batRuns: 0, qualifyingBoundary: false, byes: 2 } as unknown as P,
      { kind: 'wicket', dismissal: 'bowled', runs: 1 } as unknown as P,
    ];
    for (const p of cases) {
      const r = scoreDelivery(s, p);
      expect(r.ok, JSON.stringify(p)).toBe(false);
      expect(r.rejection, JSON.stringify(p)).toBe('invalid_delivery');
      expect(r.state).toBe(s);
      expect(r.facts).toBeNull();
      expect(s).toEqual(before);
    }
  });

  it('rejects a missing or non-boolean qualifyingBoundary (S02, ASM-17)', () => {
    const s = newMatch();
    const before = structuredClone(s);
    const cases: P[] = [
      { kind: 'legal', runs: 4 } as unknown as P,
      { kind: 'legal', runs: 4, qualifyingBoundary: 'false' } as unknown as P,
      { kind: 'noball', batRuns: 0 } as unknown as P,
      { kind: 'noball', batRuns: 4, qualifyingBoundary: 1 } as unknown as P,
    ];
    for (const p of cases) {
      const r = scoreDelivery(s, p);
      expect(r.ok, JSON.stringify(p)).toBe(false);
      expect(r.rejection, JSON.stringify(p)).toBe('invalid_delivery');
      expect(r.state).toBe(s);
      expect(r.facts).toBeNull();
      expect(s).toEqual(before);
    }
  });

  it('rejects an innings-1 state that carries a match result (ASM-46)', () => {
    const completed = drive(newMatch(), seqFirst(0));
    expect(completed.inningsNumber).toBe(1);
    expect(completed.completedInnings).toHaveLength(1);
    expect(completed.result).toBeUndefined();
    const stillAdvanceable = scoreDelivery(completed, legal(0));
    expect(stillAdvanceable.rejection).toBe('innings_complete');

    const corrupt = { ...completed, result: { type: 'tie' as const } };
    const r = scoreDelivery(corrupt, legal(0));
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('malformed_state');
    expect(r.state).toBe(corrupt);
    expect(r.facts).toBeNull();
  });

  it('rejects a negative legal-ball count before looking up the bowler (CRIC-003)', () => {
    const state = newMatch();
    state.innings.legalBalls = -1;
    state.innings.currentOverIndex = -1;
    state.innings.currentOverLegalBalls = -1;

    const r = scoreDelivery(state, legal(0));
    expect(r).toMatchObject({ ok: false, facts: null, rejection: 'malformed_state' });
    expect(r.state).toBe(state);
  });

  it('succeeds on a frozen caller-owned state without mutating it (S10, CRIC-041)', () => {
    const s = newMatch();
    const sTeamRunsBefore = s.innings.teamRuns; // 0 — a fresh match
    const sStrikerBefore = s.innings.striker;
    // Freeze the caller's whole graph as a mutation canary: in a strict
    // module, any write to a nested frozen property throws a TypeError, so
    // the transition must build fresh objects and never touch `s`.
    const deepFreeze = (o: unknown): void => {
      if (o && typeof o === 'object' && !Object.isFrozen(o)) {
        Object.freeze(o);
        for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
      }
    };
    deepFreeze(s);
    const r = scoreDelivery(s, legal(1));
    expect(r.ok).toBe(true);
    expect(r.state).not.toBe(s);
    // The fresh state carries the credited run; the frozen input is untouched.
    expect(r.state.innings.teamRuns).toBe(1);
    expect(s.innings.teamRuns).toBe(sTeamRunsBefore);
    expect(s.innings.striker).toBe(sStrikerBefore);
  });
});

describe('display and config derivation', () => {
  it('overs display is quotient and remainder of six (S04, CRIC-007)', () => {
    expect(displayOvers(0)).toBe('0.0');
    expect(displayOvers(5)).toBe('0.5');
    expect(displayOvers(6)).toBe('1.0');
    expect(displayOvers(7)).toBe('1.1');
    expect(displayOvers(30)).toBe('5.0');
  });

  it('run rate truncates to two decimals without padding and is null before a legal ball (S04)', () => {
    const s = newMatch();
    expect(displayRunRate(s.innings)).toBeNull();
    const s2 = drive(newMatch(), [legal(4, true)]);
    expect(displayRunRate(s2.innings)).toBe('24'); // 6 * 4 / 1
    const s3 = drive(newMatch(), [legal(1), legal(0), legal(0), legal(0), legal(0), legal(0), legal(0)]);
    expect(displayRunRate(s3.innings)).toBe('0.85'); // 6/7 = 0.857... truncates to 0.85
    expect(displayRunRate({ teamRuns: 0, legalBalls: 1 })).toBe('0');
    expect(displayRunRate({ teamRuns: 71, legalBalls: 30 })).toBe('14.2');
    expect(displayRunRate({ teamRuns: 38, legalBalls: 16 })).toBe('14.25');
  });

  it('the batting team follows the persisted toss (S01: the winner\u2019s choice)', () => {
    const s = newMatch();
    expect(s.battingTeam).toBe(0);
    expect(s.innings.striker).toBe('A01');
    const cfg = makeConfig();
    cfg.tossDecision = 'field';
    const s2 = createMatchState(cfg);
    expect(s2.battingTeam).toBe(1);
    expect(s2.innings.striker).toBe('B01');
  });
});

describe('section 2 terminal, roster, and rejection-order fixes', () => {
  it('ball 30 keeps over index 4, six balls, and the fifth bowler (ASM-45)', () => {
    const s = drive(newMatch(), seqFirst(10));
    expect(s.innings.legalBalls).toBe(30);
    expect(s.innings.currentOverIndex).toBe(4);
    expect(s.innings.currentOverLegalBalls).toBe(6);
    expect(s.innings.bowler).toBe(s.config.teams[1].bowlingOrder[4]);
    expect(s.completedInnings).toHaveLength(1);
  });

  it('createMatchState rejects a roster that does not have five bowlers (ASM-11/12)', () => {
    const cfg = makeConfig('bad-bowl');
    cfg.teams[1].bowlingOrder = cfg.teams[1].bowlingOrder.slice(0, 3);
    expect(() => createMatchState(cfg)).toThrow(RangeError);
  });

  it('createMatchState rejects a bowler from the opposing batting order', () => {
    const cfg = makeConfig('cross-bowl');
    cfg.teams[1].bowlingOrder = ['A01', ...cfg.teams[1].bowlingOrder.slice(1)];
    expect(() => createMatchState(cfg)).toThrow(RangeError);
  });

  it.each([null, { name: 'Opponent', battingOrder: 1 }])(
    'scoring and replay reject a malformed opposing team (%j)',
    (opponent) => {
      const state = newMatch();
      state.config.teams = [state.config.teams[0], opponent as unknown as typeof state.config.teams[1]];
      expect(scoreDelivery(state, legal(0)).rejection).toBe('malformed_state');
      expect(replay(state.config, [])).toMatchObject({ ok: false, applied: 0 });
    },
  );

  it.each([12, 18, 24])('all out on ball %i can advance without lastDelivery', (balls) => {
    const dots = Array.from({ length: balls - 10 }, () => legal(0));
    const wickets = Array.from({ length: 10 }, (): P => ({ kind: 'wicket', dismissal: 'bowled' }));
    const done = drive(newMatch(), [...dots, ...wickets]);
    delete done.lastDelivery;
    expect(invariantViolations(done)).toEqual([]);
    expect(advanceInnings(done).ok).toBe(true);
  });

  it.each([legal(1), { kind: 'wide' }] satisfies P[])(
    'a chase ending at six legal balls with $kind validates without lastDelivery',
    (winningDelivery) => {
      const ballsBeforeWin = winningDelivery.kind === 'wide' ? 6 : 5;
      const before = drive(startChase(seqFirst(10)).state, seqChaseTo(10, 0, ballsBeforeWin));
      const done = drive(before, [winningDelivery]);
      delete done.lastDelivery;
      expect(invariantViolations(done)).toEqual([]);
      expect(scoreDelivery(done, legal(0)).rejection).toBe('match_complete');
    },
  );

  it('a terminal single swaps strike without rotating for the completed over (S03)', () => {
    const before = drive(startChase(seqFirst(10)).state, seqChaseTo(10, 0, 5));
    const win = scoreDelivery(before, legal(1));
    expect(win.ok).toBe(true);
    expect(win.facts?.delivery.striker).toBe(before.innings.striker);
    expect(win.state.innings.striker).toBe(before.innings.nonStriker);
    expect(win.state.innings.nonStriker).toBe(before.innings.striker);
  });

  it('ball 30 without lastDelivery still passes statePreconditionError', () => {
    const done = drive(newMatch(), seqFirst(10));
    const { lastDelivery: _ld, ...withoutLast } = done;
    void _ld;
    expect(scoreDelivery(withoutLast, legal(0)).rejection).toBe('innings_complete');
  });

  it('an unsupported kind is classified before structural invalidity (ASM-16)', () => {
    const r = scoreDelivery(newMatch(), { kind: 'bye', dismissal: 'runout' } as unknown as P);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('unsupported_delivery');
  });

  it('advanceInnings keeps lastDelivery and clones nested config (ASM-05/07)', () => {
    const start = newMatch();
    const done = drive(start, seqFirst(8));
    const adv = advanceInnings(done);
    expect(adv.ok).toBe(true);
    expect(adv.state.lastDelivery).toEqual(done.lastDelivery);
    expect(adv.state.config).not.toBe(done.config);
    expect(adv.state.completedInnings).not.toBe(done.completedInnings);
  });
});
