/**
 * WP4 (T16 Pass 2) — independent-verification helpers.
 *
 * Written by the verification workstream, not the implementation. These are
 * state-construction and trace-driving utilities only: they build match
 * configurations and drive *sequences of proposals* through the public API
 * (`scoreDelivery` / `advanceInnings` / `applyCredited`). No expected result
 * lives here — every assertion in the test files is derived from the
 * decision registry (D01–D03, S01–S13, T15, V12), the K01–K35 edge-case
 * matrix, and the invariant catalogue, never from the implementation's own
 * tests or helpers (V12, T16 Pass 2).
 *
 * Team/roster ids are synthetic (S01: 11 players per side, five designated
 * bowlers). The default config has team 0 (Alpha, "A*") batting first.
 */
import type {
  DeliveryProposal,
  MatchConfig,
  MatchState,
  TeamConfig,
} from '../src/index.js';
import { advanceInnings, createMatchState, scoreDelivery } from '../src/index.js';

export const BAT0 = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11'];
export const BAT1 = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11'];
export const BOWL0 = ['F1', 'F2', 'F3', 'F4', 'F5'];
export const BOWL1 = ['G1', 'G2', 'G3', 'G4', 'G5'];

export function makeTeam(
  name: string,
  batting: readonly string[],
  bowling: readonly string[],
): TeamConfig {
  return { name, battingOrder: [...batting], bowlingOrder: [...bowling] };
}

/** `tossDecision:'bat'`, winner 0 ⇒ team 0 (Alpha) bats first, G* bowl first. */
export function makeConfig(
  matchId = 'demo',
  tossWinner: 0 | 1 = 0,
  tossDecision: 'bat' | 'field' = 'bat',
): MatchConfig {
  return {
    matchId,
    teams: [makeTeam('Alpha', BAT0, BOWL0), makeTeam('Beta', BAT1, BOWL1)],
    tossWinner,
    tossDecision,
  };
}

/** Proposal shorthands used to author traces. */
export const legal = (runs: 0 | 1 | 2 | 3 | 4 | 6, boundary = false): DeliveryProposal => ({
  kind: 'legal',
  runs,
  qualifyingBoundary: boundary,
});
export const wide = (): DeliveryProposal => ({ kind: 'wide' });
export const noball = (
  batRuns: 0 | 1 | 2 | 3 | 4 | 6,
  boundary = false,
): DeliveryProposal => ({ kind: 'noball', batRuns, qualifyingBoundary: boundary });
export const wicket = (
  dismissal: 'bowled' | 'caught' | 'lbw' = 'bowled',
): DeliveryProposal => ({ kind: 'wicket', dismissal });

/**
 * Drive a sequence of proposals through `scoreDelivery`, asserting every step
 * is accepted. Returns the terminal state. (The caller asserts the expected
 * terminal facts in the test; this helper only enforces that the trace is
 * legal — i.e. no proposal was rejected mid-trace.)
 */
export function drive(state: MatchState, ...proposals: DeliveryProposal[]): MatchState {
  let s = state;
  for (const p of proposals) {
    const r = scoreDelivery(s, p);
    if (!r.ok) {
      throw new Error(`trace rejected at ${JSON.stringify(p)}: ${r.rejection}`);
    }
    s = r.state;
  }
  return s;
}

/** A deterministic decomposition of `runs` into legal bat-run values
 *  (sixes, fours, threes, twos, ones, zeros) — used to pad full-innings
 *  traces without hand-writing 30 balls. */
export function runDecomposition(runs: number): Array<0 | 1 | 2 | 3 | 4 | 6> {
  const out: Array<0 | 1 | 2 | 3 | 4 | 6> = [];
  for (const v of [6, 4, 3, 2, 1] as const) {
    while (runs >= v) {
      out.push(v);
      runs -= v;
    }
  }
  return out;
}

/**
 * Build the proposal sequence for a *first* innings that totals `runs` with
 * `wickets` wickets, padded to exactly 30 legal balls (over limit). Wicket
 * balls are placed first; scoring balls next; dots fill the remainder.
 * (All-out-early traces such as K24 are authored explicitly instead.)
 */
export function firstInningsProposals(runs: number, wickets: number): DeliveryProposal[] {
  if (wickets > 10) throw new Error('first innings cannot take more than ten wickets');
  const scoring = runDecomposition(runs);
  const wicketBalls: DeliveryProposal[] = Array.from({ length: wickets }, () => wicket());
  if (30 - wickets - scoring.length < 0) {
    throw new Error('cannot fit the runs/wickets into 30 balls for this fixture');
  }
  const dotBalls: DeliveryProposal[] = Array.from(
    { length: 30 - wickets - scoring.length },
    () => legal(0),
  );
  return [...wicketBalls, ...scoring.map((n) => legal(n, n >= 4)), ...dotBalls];
}

/**
 * Advance a completed first innings to a fresh chase innings with the
 * registry target (`firstRuns + 1`, S05).
 */
export function startChase(cfg: MatchConfig, firstRuns: number): MatchState {
  let s = drive(createMatchState(cfg), ...firstInningsProposals(firstRuns, 0));
  const adv = advanceInnings(s);
  if (!adv.ok) throw new Error(`advanceInnings failed: ${adv.rejection}`);
  return adv.state;
}

/**
 * Drive a chase innings to `runs` runs / `wickets` wickets over exactly
 * `balls` legal balls (a non-terminal prefix: the innings has not yet
 * reached its target nor run out). Wickets first, then scoring, then dots.
 */
export function chaseTo(
  chaseState: MatchState,
  runs: number,
  wickets: number,
  balls: number,
): MatchState {
  if (runs === 0 && wickets === 0 && balls === 0) return chaseState;
  const scoring = runDecomposition(runs);
  const wicketBalls: DeliveryProposal[] = Array.from({ length: wickets }, () => wicket());
  if (balls - wickets - scoring.length < 0) {
    throw new Error('chase fixture does not fit in `balls` legal balls');
  }
  const dots: DeliveryProposal[] = Array.from(
    { length: balls - wickets - scoring.length },
    () => legal(0),
  );
  return drive(chaseState, ...wicketBalls, ...scoring.map((n) => legal(n, n >= 4)), ...dots);
}

/** Deep-freeze a value (mutation canary, CRIC-041). Throws on any write to a
 *  frozen nested property when the code under test mutates its input. */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}
