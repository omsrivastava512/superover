/**
 * Match state construction and pure derivation helpers (S01, S04, S09).
 *
 * No scoring rules live here; `scorer.ts` owns the transitions. These helpers
 * encode the format constants (D01: five overs, eleven players), the
 * persisted-toss batting order (S01: never redraw on restart) and the fixed
 * five-bowler over rotation (S01, CRIC-036). Display values (overs, run rate)
 * are derived from the integer facts, never stored as separate authorities
 * (S04, S09).
 */
import type {
  BatterStat,
  InningsState,
  MatchConfig,
  MatchState,
} from './types.js';

/** D01: six legal deliveries per over. */
export const LEGAL_BALLS_PER_OVER = 6;
/** D01: five overs (30 legal balls) per innings. */
export const BALLS_PER_INNINGS = 30;
/** S01: ten wickets means all out. */
export const MAX_WICKETS = 10;
/** S01: eleven players per side. */
export const TEAM_SIZE = 11;

/**
 * Which team index bats first, from the persisted toss (S01). The toss winner
 * chose 'bat' or 'field'; the choice and winner are fixed in the config and
 * never redrawn on restart.
 */
export function battingTeamIndex(config: MatchConfig): 0 | 1 {
  return config.tossDecision === 'bat'
    ? config.tossWinner
    : ((1 - config.tossWinner) as 0 | 1);
}

/** Bowler for `overIndex` under the fixed rotation (S01): the 5 designated
 *  bowlers advance one each over, so no two consecutive overs share a bowler
 *  (CRIC-036) across the 5-overs-per-innings format. */
export function bowlerForOver(config: MatchConfig, battingTeam: 0 | 1, overIndex: number): string {
  const fieldingTeam = (1 - battingTeam) as 0 | 1;
  const bowlingOrder = config.teams[fieldingTeam].bowlingOrder;
  return bowlingOrder[overIndex % bowlingOrder.length]!;
}

/**
 * A fresh innings state for the given innings (S09). For innings 2 the
 * `target` is the chase target (first-innings total + 1, S05) and `isChase`
 * is true.
 */
export function createInningsState(
  config: MatchConfig,
  inningsNumber: 1 | 2,
  battingTeam: 0 | 1,
  target?: number,
): InningsState {
  const team = config.teams[battingTeam];
  const batterStats: Record<string, BatterStat> = {};
  for (const id of team.battingOrder) {
    batterStats[id] = { runs: 0, dismissed: false };
  }
  const innings: InningsState = {
    teamRuns: 0,
    wickets: 0,
    extras: 0,
    legalBalls: 0,
    striker: team.battingOrder[0]!,
    nonStriker: team.battingOrder[1]!,
    bowler: bowlerForOver(config, battingTeam, 0),
    batterStats,
    nextBatterIndex: 2,
    currentOverIndex: 0,
    currentOverRuns: 0,
    currentOverLegalBalls: 0,
    isChase: inningsNumber === 2,
  };
  if (target !== undefined) innings.target = target;
  return innings;
}

/**
 * The initial authoritative state of a match at 0/0, over 0.0 (S09, S01).
 * This is the only state a replay starts from (T15): the saved initial match
 * configuration plus the ordered credited-delivery history.
 */
export function createMatchState(config: MatchConfig): MatchState {
  const battingTeam = battingTeamIndex(config);
  return {
    config,
    inningsNumber: 1,
    battingTeam,
    innings: createInningsState(config, 1, battingTeam),
    completedInnings: [],
  };
}

/** Display overs from the integer legal-ball count: `q.r` (S04, CRIC-007). */
export function displayOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / LEGAL_BALLS_PER_OVER)}.${legalBalls % LEGAL_BALLS_PER_OVER}`;
}

/**
 * Run rate per S04: `6 * teamRuns / legalBalls`, rounded to two decimals for
 * display only. Unavailable (null) until the first legal ball.
 */
export function displayRunRate(innings: Pick<InningsState, 'teamRuns' | 'legalBalls'>): number | null {
  if (innings.legalBalls === 0) return null;
  return Math.round((6 * innings.teamRuns) / innings.legalBalls * 100) / 100;
}
