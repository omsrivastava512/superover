/**
 * WP4 (T16 Pass 2) — independent example-based expectations (V12).
 *
 * Every expected value below is derived directly from the authoritative
 * sources: the organizer brief (M2), the decision registry
 * (D01–D03, S01–S05, S12, S13), and the K01–K35 cricket edge-case matrix.
 * Traces are driven through the public API; no expectation was copied from
 * the implementation's test files or helpers (T16 Pass 2: no
 * oracle-from-production). Where the K-matrix has a worked trace, the
 * trace was re-derived from the matrix text, not from the implementation.
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  createMatchState,
  displayOvers,
  displayRunRate,
  scoreDelivery,
  type DeliveryProposal,
  type MatchState,
} from '../src/index.js';
import {
  BOWL0,
  BOWL1,
  chaseTo,
  drive,
  firstInningsProposals,
  legal,
  makeConfig,
  noball,
  startChase,
  wicket,
  wide,
} from './helpers.js';

const cfg = () => makeConfig();
const fresh = () => createMatchState(cfg());

type P = DeliveryProposal;
const legal5 = () => ({ kind: 'legal', runs: 5 } as unknown as P);
const strayKind = (kind: string) => ({ kind } as unknown as P);

describe('K-matrix delivery & scoring (independent derivations)', () => {
  it('K01 — opening wide: 1/0 at 0.0, run rate unavailable, opener still faces', () => {
    const r = scoreDelivery(fresh(), wide());
    expect(r.ok).toBe(true);
    const s = r.state.innings;
    expect(s.teamRuns).toBe(1);
    expect(s.wickets).toBe(0);
    expect(s.extras).toBe(1);
    expect(s.legalBalls).toBe(0);
    expect(displayOvers(s.legalBalls)).toBe('0.0');
    expect(displayRunRate(s)).toBeNull();
    expect(s.striker).toBe('A1');
    expect(r.facts!.delivery.legalBall).toBe(false);
  });

  it('K02 — wide then legal dot: two deliveries, one legal ball, rate 6.00', () => {
    const s = drive(fresh(), wide(), legal(0)).innings;
    expect(s.teamRuns).toBe(1);
    expect(s.legalBalls).toBe(1);
    expect(displayRunRate(s)).toBe(6);
  });

  it('K03 — no-ball, no bat runs: 1/0, one extra, striker unchanged, no legal ball', () => {
    const s = scoreDelivery(fresh(), noball(0)).state.innings;
    expect(s.teamRuns).toBe(1);
    expect(s.extras).toBe(1);
    expect(s.legalBalls).toBe(0);
    expect(s.striker).toBe('A1');
  });

  it('K04 — no-ball hit for four: team +5, four to the striker, one extra, zero legal balls', () => {
    const r = scoreDelivery(fresh(), noball(4, true));
    const s = r.state.innings;
    expect(s.teamRuns).toBe(5);
    expect(s.batterStats['A1']!.runs).toBe(4);
    expect(s.extras).toBe(1);
    expect(s.legalBalls).toBe(0);
    expect(r.facts!.delivery).toMatchObject({
      deliveryType: 'noball',
      teamDelta: 5,
      batterDelta: 4,
      extrasDelta: 1,
      legalBall: false,
    });
  });

  it('K05 — no-ball plus one completed single: team +2, one to the striker, ends swap', () => {
    const s = scoreDelivery(fresh(), noball(1)).state.innings;
    expect(s.teamRuns).toBe(2);
    expect(s.batterStats['A1']!.runs).toBe(1);
    expect(s.striker).toBe('A2'); // odd completed running run (the single)
    expect(s.nonStriker).toBe('A1');
  });

  it('K12 — legal bowled: wicket falls, the next batter takes strike, survivor stays', () => {
    const s = scoreDelivery(fresh(), wicket()).state.innings;
    expect(s.wickets).toBe(1);
    expect(s.teamRuns).toBe(0);
    expect(s.legalBalls).toBe(1);
    expect(displayOvers(s.legalBalls)).toBe('0.1');
    expect(s.batterStats['A1']!.dismissed).toBe(true);
    expect(s.striker).toBe('A3');
    expect(s.nonStriker).toBe('A2');
  });

  it('K13 — no-ball hits the stumps, adjudicated no dismissal: 1/0, no wicket, no replacement', () => {
    const r = scoreDelivery(fresh(), noball(0));
    const s = r.state.innings;
    expect(s.wickets).toBe(0);
    expect(s.teamRuns).toBe(1);
    expect(r.facts!.delivery.dismissal).toBeUndefined();
  });

  it('K14 — a no-ball with a confirmed bowled dismissal is rejected before any change', () => {
    const s = fresh();
    const before = structuredClone(s);
    const r = scoreDelivery(
      s,
      { kind: 'noball', batRuns: 0, qualifyingBoundary: false, dismissal: 'bowled' } as unknown as P,
    );
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s); // original object, not a copy
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it('K15 — legal four then six: 10/0 off two legal balls, opener on 10, rate 30.00', () => {
    const s = drive(fresh(), legal(4, true), legal(6, true)).innings;
    expect(s.teamRuns).toBe(10);
    expect(s.legalBalls).toBe(2);
    expect(displayOvers(s.legalBalls)).toBe('0.2');
    expect(s.batterStats['A1']!.runs).toBe(10);
    expect(displayRunRate(s)).toBe(30);
    expect(s.striker).toBe('A1'); // boundaries do not rotate (CRIC-015)
  });

  it('K16 — 4/0 after five legal balls, single: over completes at 5/0, opener faces next over', () => {
    let s = drive(fresh(), ...firstInningsProposals(4, 0).slice(0, 5));
    expect(s.innings.teamRuns).toBe(4);
    const r = scoreDelivery(s, legal(1));
    expect(r.ok).toBe(true);
    const st = r.state.innings;
    expect(st.teamRuns).toBe(5);
    expect(st.legalBalls).toBe(6);
    expect(st.striker).toBe('A1'); // running swap + over-end rotation cancel (K16)
    expect(st.currentOverIndex).toBe(1);
    expect(r.facts!.over).toEqual({ overIndex: 0, kind: 'completed', actualRuns: 5, legalBalls: 6 });
  });

  it('K17 — 5/0 after five, wide then dot: 6/0, over completes; S03 governs who faces', () => {
    // Independent derivation (S03): five runs off five legal balls is an ODD
    // total of completed running runs, so the ends have swapped an odd
    // number of times → A2 faces the wide. The wide adds one extra (no swap).
    // The dot is the 6th legal ball → the mandatory end-of-over rotation puts
    // A1 on strike for the next over. (The matrix's "B faces" annotation is
    // the known K17/S03 conflict already reported to the owner; the registry
    // S03 decision governs and the matrix is subordinate to it.)
    let s = drive(fresh(), ...firstInningsProposals(5, 0).slice(0, 5));
    expect(s.innings.striker).toBe('A2');
    s = drive(s, wide(), legal(0));
    expect(s.innings.teamRuns).toBe(6);
    expect(s.innings.legalBalls).toBe(6);
    expect(s.innings.striker).toBe('A1');
    // Innings 1: team 0 (Alpha) bats, so team 1's designated bowlers field
    // (S01). Over 1's bowler is BOWL1[1].
    expect(s.innings.bowler).toBe(BOWL1[1]);
  });

  it('K18 — 10/0 after five, no-ball then legal bowled: 11/1, survivor faces, new batter at the other end', () => {
    let s = drive(fresh(), ...firstInningsProposals(10, 0).slice(0, 5));
    s = drive(s, noball(0));
    expect(s.innings.teamRuns).toBe(11); // the no-ball extra crosses the bucket threshold (K18)
    const r = scoreDelivery(s, wicket());
    const st = r.state.innings;
    expect(st.wickets).toBe(1);
    expect(st.legalBalls).toBe(6);
    expect(st.striker).toBe('A2'); // end-of-over rotation: B faces
    expect(st.nonStriker).toBe('A3'); // C at the other end
    expect(r.facts!.over?.kind).toBe('completed');
  });

  it('K19 — 14/1 after six legal balls, legal dot: seventh ball starts the second over, rate 12.00', () => {
    const ch = drive(fresh(), legal(1), legal(4, true), wide(), wicket(), legal(0), legal(2), legal(6, true));
    const s = ch.innings;
    expect(s.teamRuns).toBe(14);
    expect(s.legalBalls).toBe(6);
    const r = scoreDelivery(ch, legal(0));
    expect(r.ok).toBe(true);
    const st = r.state.innings;
    expect(st.legalBalls).toBe(7);
    expect(displayOvers(st.legalBalls)).toBe('1.1');
    expect(displayRunRate(st)).toBe(12); // 6 × 14 ÷ 7 — not a division by 1.1
    expect(st.currentOverIndex).toBe(1);
    expect(st.bowler).toBe(BOWL1[1]); // innings 1: team 0 bats, team 1's bowlers field
  });
});

describe('K-matrix whole overs, finishes and results', () => {
  it('K20 — single, four, wide, bowled, dot, two, six: 14/1 over six legal balls, per-batter credit', () => {
    const s = drive(
      fresh(),
      legal(1),
      legal(4, true),
      wide(),
      wicket(),
      legal(0),
      legal(2),
      legal(6, true),
    ).innings;
    expect(s.teamRuns).toBe(14);
    expect(s.wickets).toBe(1);
    expect(s.extras).toBe(1);
    expect(s.legalBalls).toBe(6);
    expect(s.batterStats['A1']!.runs).toBe(1);
    expect(s.batterStats['A2']!.runs).toBe(4);
    expect(s.batterStats['A3']!.runs).toBe(8); // leads the innings
    // Independent decomposition check (CRIC-004):
    const batterTotal = Object.values(s.batterStats).reduce((a, b) => a + b.runs, 0);
    expect(batterTotal + s.extras).toBe(s.teamRuns);
    expect(displayRunRate(s)).toBe(14); // 6 × 14 ÷ 6
  });

  it('K22 — 0,1,0,0,0,1: 2/0 over six legal balls, rate 2.00', () => {
    const s = drive(fresh(), legal(0), legal(1), legal(0), legal(0), legal(0), legal(1)).innings;
    expect(s.teamRuns).toBe(2);
    expect(displayRunRate(s)).toBe(2);
  });

  it('K23 — first innings 10/2 at the 30th legal ball: innings complete, chase target 11', () => {
    const s = drive(fresh(), ...firstInningsProposals(10, 2));
    expect(s.innings.legalBalls).toBe(30);
    expect(displayOvers(s.innings.legalBalls)).toBe('5.0');
    // No delivery may be appended to a completed innings (INNI-007).
    const rejected = scoreDelivery(s, legal(0));
    expect(rejected.ok).toBe(false);
    expect(rejected.rejection).toBe('innings_complete');
    expect(rejected.state).toBe(s);
    const adv = advanceInnings(s);
    expect(adv.ok).toBe(true);
    const st = adv.state;
    expect(st.inningsNumber).toBe(2);
    expect(st.battingTeam).toBe(1);
    expect(st.innings.target).toBe(11); // S05: first total + 1
    expect(st.innings.striker).toBe('B1');
    expect(st.innings.bowler).toBe(BOWL0[0]); // team 0 now fields
    expect(st.completedInnings[0]).toMatchObject({
      inningsNumber: 1,
      battingTeam: 0,
      teamRuns: 10,
      wickets: 2,
      legalBalls: 30,
      reason: 'over_limit',
    });
    // The preserved snapshot is untouched by the advance step (S13).
    expect(st.completedInnings[0]!.teamRuns).toBe(10);
  });

  it('K24 — 21/9 after 14 legal balls, tenth wicket on ball 15: all out at 21/10, target 22', () => {
    // 21 runs off 5 balls (6,6,4,4,1) plus nine wickets = 14 legal balls.
    const s = drive(fresh(), ...firstInningsProposals(21, 9).slice(0, 14));
    expect(s.innings.teamRuns).toBe(21);
    expect(s.innings.wickets).toBe(9);
    // Advancing is refused while the innings is still live (9 wickets, 14 balls).
    expect(advanceInnings(s).rejection).toBe('innings_not_complete');
    const r = scoreDelivery(s, wicket());
    expect(r.ok).toBe(true);
    const st = r.state.innings;
    expect(st.wickets).toBe(10);
    expect(st.teamRuns).toBe(21);
    expect(st.legalBalls).toBe(15);
    expect(displayOvers(st.legalBalls)).toBe('2.3');
    // No eleventh batter is introduced (INNI-019, S01: ten wickets = all out).
    expect(st.nextBatterIndex).toBe(11);
    const adv = advanceInnings(r.state);
    expect(adv.ok).toBe(true);
    expect(adv.state.innings.target).toBe(22);
    expect(adv.state.completedInnings[0]!.reason).toBe('all_out');
  });

  it('K25 — target 11, 10/0 after four, a wide wins: 11/0 at 0.4, started over closed with its actual runs', () => {
    // Registry witness form: target 11, 10/0 after 4 legal balls (S12/K25).
    const s = chaseTo(startChase(cfg(), 10), 10, 0, 4);
    const r = scoreDelivery(s, wide());
    expect(r.ok).toBe(true);
    const st = r.state.innings;
    expect(st.teamRuns).toBe(11);
    expect(st.legalBalls).toBe(4);
    expect(displayOvers(st.legalBalls)).toBe('0.4');
    expect(r.state.result).toEqual({ type: 'wickets', winner: 1, margin: 10 });
    // D09/S13: the started over is settled once, with actual team runs incl. extras.
    expect(r.facts!.over).toEqual({ overIndex: 0, kind: 'early_closed', actualRuns: 11, legalBalls: 4 });
    expect(r.facts!.innings).not.toBeNull();
    // No second delivery may be accepted (INNI-007).
    const after = scoreDelivery(r.state, legal(0));
    expect(after.ok).toBe(false);
    expect(after.rejection).toBe('match_complete');
  });

  it('K26 — the winning no-ball penalty ends the chase before any bat action is credited', () => {
    const s = chaseTo(startChase(cfg(), 10), 10, 0, 4);
    const r = scoreDelivery(s, noball(6, true)); // proposal carries a six…
    const st = r.state.innings;
    expect(r.ok).toBe(true);
    expect(st.teamRuns).toBe(11); // …but only the penalty is credited (S12, K26)
    expect(r.facts!.delivery.batterDelta).toBe(0);
    expect(r.facts!.delivery.extrasDelta).toBe(1);
    expect(st.legalBalls).toBe(4);
    expect(r.state.result?.type).toBe('wickets');
  });

  it('K27 — the qualifying boundary is credited in full past the target (9/0, target 11, a four → 13/0)', () => {
    const s = chaseTo(startChase(cfg(), 10), 9, 0, 3);
    const r = scoreDelivery(s, legal(4, true));
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(13);
    expect(r.facts!.delivery.batterDelta).toBe(4);
    expect(r.state.result).toEqual({ type: 'wickets', winner: 1, margin: 10 });
  });

  it('K28 — chase and over complete together: one delivery, one closure, result recorded', () => {
    const s = chaseTo(startChase(cfg(), 10), 10, 0, 5);
    const r = scoreDelivery(s, legal(1));
    const st = r.state.innings;
    expect(st.teamRuns).toBe(11);
    expect(st.legalBalls).toBe(6);
    // The single delivery closes the over (completed), the innings and the
    // match — exactly one settlement-triggering closure (S13, INNI-016).
    expect(r.facts!.over).toEqual({ overIndex: 0, kind: 'completed', actualRuns: 11, legalBalls: 6 });
    expect(r.facts!.innings?.reason).toBe('chase_reached');
    expect(r.facts!.match).not.toBeNull();
    expect(r.state.result).toEqual({ type: 'wickets', winner: 1, margin: 10 });
  });

  it('K29 — equal completed totals: a tie, no tie-break (D03, INNI-008)', () => {
    const s = chaseTo(startChase(cfg(), 30), 30, 3, 29);
    const r = scoreDelivery(s, legal(0));
    expect(r.ok).toBe(true);
    expect(r.state.result).toEqual({ type: 'tie' });
    expect(r.facts!.match).toEqual({ result: { type: 'tie' }, innings1Runs: 30, innings2Runs: 30 });
    expect(r.facts!.innings?.reason).toBe('over_limit');
  });

  it('K30 — the chasers fall one short: the first side wins by one run (INNI-009)', () => {
    const s = chaseTo(startChase(cfg(), 30), 29, 3, 29);
    const r = scoreDelivery(s, legal(0));
    expect(r.state.result).toEqual({ type: 'runs', winner: 0, margin: 1 });
  });

  it('K31 — legal LBW: 0/1 on ball one, the next batter faces', () => {
    const r = scoreDelivery(fresh(), wicket('lbw'));
    const s = r.state.innings;
    expect(s.wickets).toBe(1);
    expect(s.teamRuns).toBe(0);
    expect(s.striker).toBe('A3');
  });

  it('K34 — a catch on ball one: the new batter faces', () => {
    const r = scoreDelivery(fresh(), wicket('caught'));
    const st = r.state.innings;
    expect(st.wickets).toBe(1);
    expect(st.teamRuns).toBe(0);
    expect(st.legalBalls).toBe(1);
    expect(st.striker).toBe('A3');
    expect(st.nonStriker).toBe('A2');
  });

  it('K34 — a catch on the sixth ball: the survivor faces the next over (K34 repeat)', () => {
    const s = drive(fresh(), legal(0), legal(0), legal(0), legal(0), legal(0));
    const r = scoreDelivery(s, wicket('caught'));
    const st = r.state.innings;
    expect(st.wickets).toBe(1);
    expect(st.striker).toBe('A2');
    expect(st.nonStriker).toBe('A3');
  });
});

describe('S12 terminal-cutoff credit rule (independent witnesses)', () => {
  it('a proposed three running runs with one needed credits only the winning single', () => {
    const s = chaseTo(startChase(cfg(), 10), 10, 0, 4);
    const r = scoreDelivery(s, legal(3));
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(11);
    expect(r.facts!.delivery.batterDelta).toBe(1);
    expect(r.facts!.delivery.teamDelta).toBe(1);
    expect(r.state.result?.type).toBe('wickets');
  });

  it('a non-boundary six that would win is truncated to the need', () => {
    // 10/0, target 11: a *running* six proposal cannot win — only 1 is
    // needed, so the credit is the single winning run (S12: boundary in full,
    // running runs only as many as needed).
    const s = chaseTo(startChase(cfg(), 10), 10, 0, 4);
    const r = scoreDelivery(s, legal(6, false)); // all-runs six, not a boundary
    expect(r.ok).toBe(true);
    expect(r.state.innings.teamRuns).toBe(11);
    expect(r.facts!.delivery.batterDelta).toBe(1);
    expect(r.state.result?.type).toBe('wickets');
  });

  it('a qualifying no-ball four past the target is credited in full (no-ball K27)', () => {
    const s = chaseTo(startChase(cfg(), 10), 9, 0, 3);
    const r = scoreDelivery(s, noball(4, true));
    expect(r.ok).toBe(true);
    // 1 (extra) + 4 (batter) = 5 credited in full: 9 + 5 = 14 ≥ 11.
    expect(r.state.innings.teamRuns).toBe(14);
    expect(r.facts!.delivery.batterDelta).toBe(4);
    expect(r.state.result?.type).toBe('wickets');
  });

  it('a no-ball truncated by the cutoff is recorded without a running qualifier', () => {
    const s = chaseTo(startChase(cfg(), 10), 10, 0, 4);
    const r = scoreDelivery(s, noball(1, false));
    expect(r.ok).toBe(true);
    // Only the penalty alone reaches 11; the bat run is not credited.
    expect(r.facts!.delivery.batterDelta).toBe(0);
    expect(r.facts!.delivery.extrasDelta).toBe(1);
    expect(r.facts!.delivery.teamDelta).toBe(1);
    expect(r.facts!.delivery.qualifier).toBe('none');
  });
});

describe('INNI terminal witnesses', () => {
  it('INNI-018 — the first delivery of a one-run chase is a winning wide: 1/0 at 0.0, rate unavailable', () => {
    const s = startChase(cfg(), 0);
    expect(s.innings.target).toBe(1);
    const r = scoreDelivery(s, wide());
    const st = r.state.innings;
    expect(st.teamRuns).toBe(1);
    expect(st.legalBalls).toBe(0);
    expect(displayRunRate(st)).toBeNull();
    expect(r.state.result).toEqual({ type: 'wickets', winner: 1, margin: 10 });
    expect(r.facts!.over).toEqual({ overIndex: 0, kind: 'early_closed', actualRuns: 1, legalBalls: 0 });
    // The innings closure is recorded even with zero legal balls (S13).
    expect(r.facts!.innings?.reason).toBe('chase_reached');
  });

  it('INNI-019 — the tenth wicket on the 30th legal ball ends the over and innings exactly once', () => {
    // Nine wickets, 29 legal balls; the 30th ball takes the last wicket.
    const setup = drive(fresh(), ...firstInningsProposals(0, 9).slice(0, 29));
    expect(setup.innings.wickets).toBe(9);
    expect(setup.innings.legalBalls).toBe(29);
    const r = scoreDelivery(setup, wicket());
    const st = r.state.innings;
    expect(st.wickets).toBe(10);
    expect(st.legalBalls).toBe(30);
    // No nonexistent replacement batter: the index plateaus at 11.
    expect(st.nextBatterIndex).toBe(11);
    expect(r.facts!.over?.kind).toBe('completed'); // the 30th ball completes the over too
    expect(r.facts!.innings?.reason).toBe('all_out');
    expect(r.facts!.match).toBeNull(); // innings 1: no match result yet
    const rejected = scoreDelivery(r.state, legal(0));
    expect(rejected.rejection).toBe('innings_complete');
    const adv = advanceInnings(r.state);
    expect(adv.ok).toBe(true);
    expect(adv.state.innings.target).toBe(1); // 0 + 1 (S05)
  });

  it('the innings-1 over closure carries no match result (deduplication of coincident facts)', () => {
    const s = drive(fresh(), ...firstInningsProposals(20, 4));
    const f = s; // innings complete: 20/4 at 30 legal balls
    expect(f.innings.legalBalls).toBe(30);
    const adv = advanceInnings(f);
    expect(adv.ok).toBe(true);
    expect(adv.state.result).toBeUndefined();
    expect(adv.state.completedInnings).toHaveLength(1);
  });
});

describe('strike and bowler rotation (S01, S03, CRIC-036)', () => {
  it('the persisted toss fixes the batting order; it is never redrawn', () => {
    const c = makeConfig('m', 0, 'bat');
    expect(createMatchState(c).battingTeam).toBe(0);
    const c1 = makeConfig('m', 1, 'bat');
    expect(createMatchState(c1).battingTeam).toBe(1);
    expect(createMatchState(c1).innings.striker).toBe('B1');
    const cf = makeConfig('m', 0, 'field');
    expect(createMatchState(cf).battingTeam).toBe(1);
    const cf2 = makeConfig('m', 1, 'field');
    expect(createMatchState(cf2).battingTeam).toBe(0);
    expect(createMatchState(cf2).innings.striker).toBe('A1');
  });

  it("the fielding side's bowlers rotate in fixed over order: G1..G5, no consecutive repeat", () => {
    // Inspect each over's designated bowler from an independent fresh state
    // driven just past the start of that over (6*o + 1 legal dots, all < 30
    // so no innings overflow). Innings 1: team 0 (Alpha) bats, team 1's
    // designated bowlers (G*) field in the fixed rotation (S01, CRIC-036).
    const seen: string[] = [];
    for (let o = 0; o < 5; o++) {
      const s = drive(createMatchState(cfg()), ...firstInningsProposals(0, 0).slice(0, 6 * o + 1));
      seen.push(s.innings.bowler);
    }
    expect(seen).toEqual([BOWL1[0], BOWL1[1], BOWL1[2], BOWL1[3], BOWL1[4]]);
    // No two consecutive overs share a bowler (CRIC-036):
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });

  it('penalty extras alone never rotate strike (CRIC-016)', () => {
    const s = drive(fresh(), wide(), wide(), noball(0)).innings;
    expect(s.striker).toBe('A1');
    expect(s.teamRuns).toBe(3);
  });

  it('even completed running runs do not rotate; a single does (CRIC-014)', () => {
    let s = drive(fresh(), legal(2)).innings;
    expect(s.striker).toBe('A1');
    s = drive(fresh(), legal(2), legal(1)).innings;
    expect(s.striker).toBe('A2');
    // Two singles rotate twice, back to the opener on the fourth ball:
    const s4 = drive(fresh(), legal(1), legal(1)).innings;
    expect(s4.striker).toBe('A1');
  });

  it('the incoming batter faces immediately after a wicket mid-over (K12/K31)', () => {
    const s = drive(fresh(), legal(1), wicket()).innings;
    expect(s.striker).toBe('A3'); // replacement takes the strike end (S03)
    // The single already moved A2 to the strike end, where the wicket fell;
    // the survivor A1 stays on the non-strike end.
    expect(s.nonStriker).toBe('A1');
  });

  it('innings 2 uses the fielding side’s designated bowlers', () => {
    const s = startChase(cfg(), 5);
    expect(s.innings.bowler).toBe(BOWL0[0]);
    const s2 = drive(s, legal(0), legal(1), legal(0), legal(0), legal(0), legal(0));
    expect(s2.innings.bowler).toBe(BOWL0[1]);
    // B-team batters on strike:
    expect(['B1', 'B2']).toContain(s2.innings.striker);
    void BOWL1;
  });
});

describe('rejection corpus (S02 baseline boundary; CRIC-020/027/029/030)', () => {
  const base = () => drive(fresh(), legal(1)); // mid-innings state

  // Out-of-vocabulary outcomes are rejected with zero side effects.
  // Supported-kind payloads that smuggle extra outcome fields are rejected
  // as invalid_delivery (F1 / ASM-17), covered in defects.test.ts.
  it.each([
    ['bye', { kind: 'bye', runs: 1 }],
    ['leg-bye', { kind: 'legbye', runs: 2 }],
    ['wide superseded by no-ball (K06)', { kind: 'combined_wide_noball' }],
    ['no-ball plus byes (K11)', { kind: 'noball_with_byes' }],
    ['run-out (K32)', { kind: 'runout' }],
    ['stumping (K33)', { kind: 'stumping' }],
    ['dead ball (K35)', { kind: 'deadball' }],
    ['unknown kind', { kind: 'no_such_outcome' }],
  ] as const)('unsupported "%s" is rejected as unsupported_delivery with zero side effects', (_, p) => {
    const s = base();
    const before = structuredClone(s);
    const r = scoreDelivery(s, p as unknown as P);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('unsupported_delivery');
    expect(r.state).toBe(s);
    expect(r.facts).toBeNull();
    expect(s).toEqual(before);
  });

  it('structurally invalid proposals are rejected as invalid_delivery', () => {
    const cases: P[] = [
      legal5(),
      { kind: 'legal', runs: -1 } as unknown as P,
      { kind: 'legal', runs: 7 } as unknown as P,
      { kind: 'legal', runs: 2, qualifyingBoundary: true } as P, // flag under 4
      { kind: 'noball', batRuns: 5 } as unknown as P,
      { kind: 'noball', batRuns: 1, qualifyingBoundary: true } as P,
      { kind: 'wicket', dismissal: 'runout' } as unknown as P,
      { kind: 'noball', batRuns: 0, dismissal: 'caught' } as unknown as P, // K14
    ];
    for (const p of cases) {
      const s = base();
      const before = structuredClone(s);
      const r = scoreDelivery(s, p);
      expect(r.ok, JSON.stringify(p)).toBe(false);
      expect(r.rejection, JSON.stringify(p)).toBe('invalid_delivery');
      expect(r.state).toBe(s);
      expect(s).toEqual(before);
    }
  });

  it('a delivery after the match is complete is rejected as match_complete', () => {
    // Target 1 (chase of a 0 first innings): one legal single ends the match.
    const done = drive(startChase(cfg(), 0), legal(1));
    expect(done.result).toBeDefined();
    const r = scoreDelivery(done, legal(1));
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('match_complete');
    expect(r.state).toBe(done);
  });

  it('a delivery into a completed, unadvanced innings is rejected as innings_complete', () => {
    const s1 = drive(fresh(), ...firstInningsProposals(8, 1));
    const r = scoreDelivery(s1, legal(1));
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('innings_complete');
    expect(r.state).toBe(s1);
  });

  it('an inconsistent state is rejected as malformed_state before the proposal is considered', () => {
    const good = fresh();
    const bad = structuredClone(good);
    bad.innings.striker = 'B9'; // not in the batting team’s order
    const r = scoreDelivery(bad, legal(1));
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('malformed_state');
    expect(r.state).toBe(bad);

    const bad2 = structuredClone(good);
    bad2.innings.wickets = 11;
    expect(scoreDelivery(bad2, legal(1)).rejection).toBe('malformed_state');

    const bad3 = structuredClone(good);
    bad3.innings.teamRuns = 5; // ≠ batter runs (3) + extras (1)
    bad3.innings.batterStats['A1']!.runs = 3;
    bad3.innings.extras = 1;
    expect(scoreDelivery(bad3, legal(1)).rejection).toBe('malformed_state');
  });

  it('advanceInnings refuses invalid invocations with the state unchanged', () => {
    const freshState = fresh();
    expect(advanceInnings(freshState).rejection).toBe('innings_not_complete');
    const two = startChase(cfg(), 4);
    expect(advanceInnings(two).rejection).toBe('not_first_innings');
    // A finished match (one-run chase lost to a winning wide) rejects too.
    const done = drive(startChase(cfg(), 0), wide());
    expect(done.result).toBeDefined();
    expect(advanceInnings(done).rejection).toBe('match_complete');
  });
});
