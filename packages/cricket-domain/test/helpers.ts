/**
 * Shared fixtures for the isolated-domain tests.
 *
 * Team/roster fixtures are synthetic (S01: two fictional teams, 11 players
 * each, five designated bowlers). Expectations in the tests are taken from
 * the registry's K-matrix and S12/INNI witnesses, not from the
 * implementation's behavior (V12).
 */
import { createMatchState } from '../src/index.js';
import { advanceInnings, scoreDelivery } from '../src/index.js';
import type { DeliveryProposal, MatchConfig, MatchState, TeamConfig } from '../src/index.js';

export function team(prefix: string): TeamConfig {
  const batting = [];
  for (let i = 1; i <= 11; i++) batting.push(`${prefix}${String(i).padStart(2, '0')}`);
  return {
    name: `${prefix} team`,
    battingOrder: batting,
    bowlingOrder: batting.slice(1, 6),
  };
}

/** Team 0 (Alpha) wins the toss and chooses to bat. */
export function makeConfig(matchId = 'demo'): MatchConfig {
  return {
    matchId,
    teams: [team('A'), team('B')],
    tossWinner: 0,
    tossDecision: 'bat',
  };
}

export function newMatch(matchId?: string): MatchState {
  return createMatchState(makeConfig(matchId));
}

/** Apply a sequence of proposals; every step must be accepted. Throws with
 *  the delivery index in the message on failure. */
export function drive(state: MatchState, proposals: readonly DeliveryProposal[]): MatchState {
  let s = state;
  for (let i = 0; i < proposals.length; i++) {
    const r = scoreDelivery(s, proposals[i]!);
    if (!r.ok) {
      throw new Error(
        `drive failed at proposal ${i}: ${JSON.stringify(proposals[i])} -> ${r.rejection}`,
      );
    }
    s = r.state;
  }
  return s;
}

/** Run a first-innings sequence, advance to the chase, and return the
 *  second-innings state (and the completed-innings snapshot). */
export function startChase(
  firstInnings: readonly DeliveryProposal[],
  matchId?: string,
): { state: MatchState; completedFirst: MatchState['completedInnings'][number] } {
  let s = drive(newMatch(matchId), firstInnings);
  const adv = advanceInnings(s);
  if (!adv.ok) throw new Error(`advanceInnings failed: ${adv.rejection}`);
  s = adv.state;
  return { state: s, completedFirst: s.completedInnings[0]! };
}

/** Allocate `runs` across exactly `gaps` legal non-wicket balls using only
 *  0/1/2/3/4/6 (4 and 6 counted as qualifying boundaries). Returns null when
 *  impossible. A solution always exists for the fixture targets used in tests
 *  because a gap can carry up to six runs. */
function allocateRuns(
  runs: number,
  gaps: number,
): Array<{ kind: 'legal'; runs: 0 | 1 | 2 | 3 | 4 | 6; qualifyingBoundary: boolean }> | null {
  if (gaps < 0 || runs < 0 || runs > 6 * gaps) return null;
  const out: Array<{ kind: 'legal'; runs: 0 | 1 | 2 | 3 | 4 | 6; qualifyingBoundary: boolean }> = [];
  let rem = runs;
  for (let g = 0; g < gaps; g++) {
    const last = g === gaps - 1;
    let placed = false;
    // The final slot must absorb the exact remainder (which the invariant
    // below guarantees is at most six); other slots keep the remainder
    // within the remaining capacity.
    const candidates: number[] = last ? [2, 1, 0, 3, 4, 6] : [6, 4, 2, 1, 0, 3];
    for (const r of candidates) {
      if (r > rem) continue;
      if (last && r !== rem) continue;
      const after = rem - r;
      if (!last && after > 6 * (gaps - 1 - g)) continue;
      out.push({
        kind: 'legal',
        runs: r as 0 | 1 | 2 | 3 | 4 | 6,
        qualifyingBoundary: r >= 4,
      });
      rem = after;
      placed = true;
      break;
    }
    if (!placed) return null;
  }
  return out;
}

/**
 * A first-innings sequence of exactly 30 legal balls, `runs` total, no
 * wickets: the innings ends on the 30th ball (over limit, D01). Drives the
 * scorer; doubles as a replay fixture.
 */
export function seqFirst(runs: number): DeliveryProposal[] {
  const filler = allocateRuns(runs, 30);
  if (!filler) throw new Error(`cannot allocate ${runs} runs over 30 balls`);
  return filler;
}

/**
 * A chase-innings sequence that reaches `(runs, wickets)` in exactly
 * `legal` legal balls (wickets < 10 so it never ends all-out, and `runs`
 * stays below the target so the chase is not reached early). Drives the
 * scorer from the chase start.
 */
export function seqChaseTo(runs: number, wickets: number, legal: number): DeliveryProposal[] {
  if (wickets > 10 || legal > 30) throw new Error('bad chase fixture');
  const filler = allocateRuns(runs, legal - wickets);
  if (!filler) throw new Error(`chase fixture not constructible`);
  const slots = new Set<number>();
  if (wickets > 0) {
    const step = legal / wickets;
    for (let i = 0; i < wickets; i++) slots.add(Math.min(legal - 1, Math.round(i * step)));
    if (slots.size !== wickets) throw new Error('chase wicket slot collision');
  }
  const out: DeliveryProposal[] = [];
  let fi = 0;
  for (let slot = 0; slot < legal; slot++) {
    out.push(slots.has(slot) ? { kind: 'wicket', dismissal: 'bowled' } : filler[fi++]!);
  }
  if (fi !== filler.length) throw new Error('chase filler miscount');
  return out;
}

/**
 * A first-innings all-out fixture: `wickets` legal wickets interleaved with
 * filler to reach `legal` balls total, `runs` total, ending all-out on the
 * wicket delivery when `wickets === 10`.
 */
export function firstInningsFixture(runs: number, wickets: number, legal: number): DeliveryProposal[] {
  const filler = allocateRuns(runs, legal - wickets);
  if (!filler || wickets > 10) throw new Error(`fixture not constructible`);
  const slots = new Set<number>();
  if (wickets > 0) {
    const step = legal / wickets;
    for (let i = 0; i < wickets; i++) slots.add(Math.min(legal - 1, Math.round(i * step)));
  }
  const out: DeliveryProposal[] = [];
  let fi = 0;
  for (let slot = 0; slot < legal; slot++) {
    out.push(slots.has(slot) ? { kind: 'wicket', dismissal: 'bowled' } : filler[fi++]!);
  }
  if (fi !== filler.length) throw new Error('filler miscount');
  return out;
}
