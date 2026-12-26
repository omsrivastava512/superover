/**
 * WP4 (T16 Pass 2) — independent invariant + immutability checks (V12
 * invariant-based leg; catalogue CRIC-002/003/004/005/007/034/041, INNI-001/002).
 *
 * These are the checks I would write if I had never seen the implementation's
 * invariant list: each derives directly from a registry decision or catalogue
 * invariant. They are exercised against a broad set of states constructed by
 * driving real proposal sequences — the states are *implementation-produced*,
 * but the expectations are not (V12: invariant-based tests are a necessary,
 * not sufficient, oracle and are paired with the independent examples).
 */
import { describe, expect, it } from 'vitest';
import {
  advanceInnings,
  createMatchState,
  invariantViolations,
  scoreDelivery,
  type DeliveryProposal,
  type MatchState,
} from '../src/index.js';
import {
  deepFreeze,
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

/** Collect a spread of reachable states across both innings. */
function stateCorpus(): Array<{ label: string; state: MatchState }> {
  const out: Array<{ label: string; state: MatchState }> = [];
  // A: a full first innings, various scores/wickets.
  for (const [runs, w] of [
    [0, 0],
    [12, 3],
    [23, 7],
    [34, 1],
  ] as const) {
    out.push({ label: `inn1 ${runs}/${w}`, state: drive(fresh(), ...firstInningsProposals(runs, w)) });
  }
  // B: chase prefixes of a live target.
  out.push({ label: 'chase 0/0', state: startChase(cfg(), 10) });
  out.push({ label: 'chase 5/2 @ 8', state: drive(startChase(cfg(), 15), ...legalTrace(5, 2, 8)) });
  // C: a live chase prefix. Target is 6, so an opening wide leaves 1/0 and
  // does not end the match.
  out.push({ label: 'chase 1/0 after opening wide', state: drive(startChase(cfg(), 5), wide()) });
  return out;
}

/** A non-terminal legal trace to `runs`/`wickets` over `balls` legal balls. */
function legalTrace(runs: number, wickets: number, balls: number): DeliveryProposal[] {
  const scoring = decompose(runs);
  const dots = Array.from({ length: balls - wickets - scoring.length }, () => legal(0));
  const wkts = Array.from({ length: wickets }, () => wicket());
  return [...wkts, ...scoring.map((n) => legal(n, n >= 4)), ...dots];
}

function decompose(runs: number): Array<0 | 1 | 2 | 3 | 4 | 6> {
  const out: Array<0 | 1 | 2 | 3 | 4 | 6> = [];
  for (const v of [6, 4, 3, 2, 1] as const) {
    while (runs >= v) {
      out.push(v as 0 | 1 | 2 | 3 | 4 | 6);
      runs -= v;
    }
  }
  return out;
}

describe('state invariants hold on every reachable state in the corpus', () => {
  it.each(stateCorpus().map((c) => [c.label, c] as const))(
    'invariantViolations is empty for %s',
    (_label, c) => {
      expect(invariantViolations(c.state), c.label).toEqual([]);
    },
  );

  it('CRIC-004: team runs = Σ batter runs + extras on every corpus state', () => {
    for (const c of stateCorpus()) {
      const inn = c.state.innings;
      const batterTotal = Object.values(inn.batterStats).reduce((a, b) => a + b.runs, 0);
      expect(inn.teamRuns, c.label).toBe(batterTotal + inn.extras);
    }
  });

  it('CRIC-005/INNI-001/002: wickets ≤ 10 and legalBalls ≤ 30 on every corpus state', () => {
    for (const c of stateCorpus()) {
      expect(c.state.innings.wickets, c.label).toBeLessThanOrEqual(10);
      expect(c.state.innings.legalBalls, c.label).toBeLessThanOrEqual(30);
    }
  });

  it('CRIC-003: every state component is a nonnegative integer', () => {
    for (const c of stateCorpus()) {
      const inn = c.state.innings;
      for (const x of [inn.teamRuns, inn.wickets, inn.extras, inn.legalBalls, inn.nextBatterIndex]) {
        expect(Number.isInteger(x) && x >= 0, c.label).toBe(true);
      }
    }
  });

  it('CRIC-033 (prefix monotonicity): team runs never decrease within an innings', () => {
    let s = fresh();
    let prev = s.innings.teamRuns;
    const trace: DeliveryProposal[] = [
      legal(0), wide(), noball(2), legal(4, true), wicket(), legal(1), legal(6, true),
      wide(), legal(0), noball(3), legal(2), wicket('caught'), legal(0), legal(1),
    ];
    for (const p of trace) {
      const r = scoreDelivery(s, p);
      expect(r.ok).toBe(true);
      s = r.state;
      expect(s.innings.teamRuns).toBeGreaterThanOrEqual(prev);
      prev = s.innings.teamRuns;
    }
  });

  it('an illegal ball (wide/no-ball) never increments the legal-ball count', () => {
    let s = fresh();
    const ballsBefore = s.innings.legalBalls;
    s = drive(s, wide(), noball(1), wide());
    expect(s.innings.legalBalls).toBe(ballsBefore); // zero legal balls advanced
    expect(s.innings.currentOverLegalBalls).toBe(0);
  });

  it('CRIC-007: within-over remainder is always 0..5 (a full over resets it)', () => {
    let s = fresh();
    for (const p of [legal(0), wide(), legal(1), legal(2), legal(0), noball(0), legal(6, true)]) {
      s = drive(s, p);
      expect(s.innings.currentOverLegalBalls).toBe(s.innings.legalBalls % 6);
      expect(s.innings.currentOverLegalBalls).toBeLessThanOrEqual(5);
    }
  });

  it('INNI-003/INNI-011: advancing a completed innings 1 resets active facts and sets the chase target', () => {
    const s1 = drive(fresh(), ...firstInningsProposals(15, 4));
    const adv = advanceInnings(s1);
    expect(adv.ok).toBe(true);
    const s2 = adv.state;
    expect(s2.inningsNumber).toBe(2);
    expect(s2.innings.teamRuns).toBe(0);
    expect(s2.innings.wickets).toBe(0);
    expect(s2.innings.legalBalls).toBe(0);
    expect(s2.innings.target).toBe(16); // S05
    expect(s2.completedInnings[0]!.teamRuns).toBe(15);
    expect(s2.completedInnings).toHaveLength(1);
  });
});

describe('immutability (S10, CRIC-041)', () => {
  it('a valid transition never mutates a deep-frozen input graph', () => {
    const s = deepFreeze(fresh());
    const r = scoreDelivery(s, legal(1));
    expect(r.ok).toBe(true);
    expect(r.state).not.toBe(s);
    // The frozen input is untouched:
    expect(s.innings.teamRuns).toBe(0);
    expect(r.state.innings.teamRuns).toBe(1);
  });

  it('an invalid transition returns the SAME input object and no facts', () => {
    const s = fresh();
    const r = scoreDelivery(s, { kind: 'legal', runs: 5 } as unknown as DeliveryProposal);
    expect(r.ok).toBe(false);
    expect(r.rejection).toBe('invalid_delivery');
    expect(r.state).toBe(s); // reference identity, not a copy
    expect(r.facts).toBeNull();
  });

  it('advanceInnings on a not-complete innings returns the input unchanged', () => {
    const s = fresh();
    const r = advanceInnings(s);
    expect(r.ok).toBe(false);
    expect(r.state).toBe(s);
  });

  it('nested caller-owned batterStats is not aliased into the returned state', () => {
    const s = fresh();
    const frozenStats = s.innings.batterStats;
    const r = scoreDelivery(s, legal(2));
    expect(r.ok).toBe(true);
    // Mutating the returned state’s new nested object must not affect the
    // caller’s original nested object (CRIC-041 “later update cannot corrupt
    // earlier snapshots”).
    r.state.innings.batterStats['A1']!.runs = 999;
    expect(frozenStats['A1']!.runs).toBe(0);
  });
});
