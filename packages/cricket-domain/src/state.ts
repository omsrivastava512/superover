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
/** S01: five designated bowlers per side. */
export const BOWLERS_PER_TEAM = 5;
/** D01: five overs per innings. */
export const OVERS_PER_INNINGS = 5;

/** Over position from the legal-ball count. When an innings ends on the last
 *  ball of an over, the completed over stays put (index N, 6 balls) instead of
 *  wrapping to a phantom next over (ASM-45). */
export function expectedOverPosition(
  legalBalls: number,
  inningsComplete = false,
  endedOnLegalBall = false,
): {
  currentOverIndex: number;
  currentOverLegalBalls: number;
} {
  // Only a legal ball can finish an over. A winning wide/no-ball after 6/12/…
  // legal balls must keep the already-advanced over position.
  if (
    inningsComplete &&
    (endedOnLegalBall || legalBalls === BALLS_PER_INNINGS) &&
    legalBalls > 0 &&
    legalBalls % LEGAL_BALLS_PER_OVER === 0
  ) {
    return {
      currentOverIndex: legalBalls / LEGAL_BALLS_PER_OVER - 1,
      currentOverLegalBalls: LEGAL_BALLS_PER_OVER,
    };
  }
  return {
    currentOverIndex: Math.floor(legalBalls / LEGAL_BALLS_PER_OVER),
    currentOverLegalBalls: legalBalls % LEGAL_BALLS_PER_OVER,
  };
}

export function cloneMatchConfig(config: MatchConfig): MatchConfig {
  return {
    matchId: config.matchId,
    tossWinner: config.tossWinner,
    tossDecision: config.tossDecision,
    teams: [
      {
        name: config.teams[0]!.name,
        battingOrder: [...config.teams[0]!.battingOrder],
        bowlingOrder: [...config.teams[0]!.bowlingOrder],
      },
      {
        name: config.teams[1]!.name,
        battingOrder: [...config.teams[1]!.battingOrder],
        bowlingOrder: [...config.teams[1]!.bowlingOrder],
      },
    ],
  };
}

/** Runtime config checks for S01 / INNI-015. Returns null when usable. */
export function matchConfigError(config: MatchConfig): string | null {
  if (typeof config !== 'object' || config === null) return 'match config missing or malformed';
  if (typeof config.matchId !== 'string' || config.matchId.length === 0) {
    return 'matchId must be a non-empty string';
  }
  if (!Array.isArray(config.teams) || config.teams.length !== 2) {
    return 'match config missing or malformed';
  }
  if (config.tossWinner !== 0 && config.tossWinner !== 1) return 'tossWinner must be 0 or 1';
  if (config.tossDecision !== 'bat' && config.tossDecision !== 'field') {
    return 'tossDecision must be bat or field';
  }
  for (const team of config.teams) {
    if (!team || typeof team.name !== 'string' || team.name.length === 0) {
      return 'team name must be a non-empty string';
    }
    if (!Array.isArray(team.battingOrder) || team.battingOrder.length !== TEAM_SIZE) {
      return 'team roster malformed';
    }
    if (!Array.isArray(team.bowlingOrder) || team.bowlingOrder.length !== BOWLERS_PER_TEAM) {
      return 'team roster malformed';
    }
  }
  const seen = new Set<string>();
  for (let t = 0; t < config.teams.length; t++) {
    const team = config.teams[t]!;
    const batting = new Set(team.battingOrder);
    if (batting.size !== TEAM_SIZE) return 'batting order has duplicate player ids';
    const bowling = new Set(team.bowlingOrder);
    if (bowling.size !== BOWLERS_PER_TEAM) return 'bowling order has duplicate player ids';
    const oppBatting = new Set(config.teams[1 - t]!.battingOrder);
    for (const id of team.bowlingOrder) {
      if (typeof id !== 'string' || id.length === 0) return 'bowler id must be a non-empty string';
      if (oppBatting.has(id)) return `bowler ${id} appears in the opposing batting order`;
    }
    for (const id of team.battingOrder) {
      if (typeof id !== 'string' || id.length === 0) return 'player id must be a non-empty string';
      if (seen.has(id)) return `player ${id} appears in both batting orders`;
      seen.add(id);
    }
  }
  return null;
}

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
  if (!Array.isArray(bowlingOrder) || bowlingOrder.length !== BOWLERS_PER_TEAM) {
    throw new RangeError(`bowlingOrder must contain exactly ${BOWLERS_PER_TEAM} bowlers`);
  }
  if (!Number.isInteger(overIndex) || overIndex < 0 || overIndex >= OVERS_PER_INNINGS) {
    throw new RangeError(`overIndex ${overIndex} is outside 0..${OVERS_PER_INNINGS - 1}`);
  }
  return bowlingOrder[overIndex]!;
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
  const err = matchConfigError(config);
  if (err) throw new RangeError(`invalid match config: ${err}`);
  const frozen = cloneMatchConfig(config);
  const battingTeam = battingTeamIndex(frozen);
  return {
    config: frozen,
    inningsNumber: 1,
    battingTeam,
    innings: createInningsState(frozen, 1, battingTeam),
    completedInnings: [],
  };
}

/** Display overs from the integer legal-ball count: `q.r` (S04, CRIC-007). */
export function displayOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / LEGAL_BALLS_PER_OVER)}.${legalBalls % LEGAL_BALLS_PER_OVER}`;
}

/**
 * Run rate per S04: `6 * teamRuns / legalBalls`, truncated toward zero to two
 * decimals for display only, without trailing zeros (`"14"`, `"14.2"`, `"14.25"`).
 * Unavailable (null) until the first legal ball.
 */
export function displayRunRate(innings: Pick<InningsState, 'teamRuns' | 'legalBalls'>): string | null {
  if (innings.legalBalls === 0) return null;
  const scaled = (6 * innings.teamRuns * 100) / innings.legalBalls;
  return String(Math.trunc(scaled + 1e-10) / 100);
}
