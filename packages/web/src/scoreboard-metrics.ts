import { computeRunRate } from './reducer';
import type { ScoreboardState } from './types';

/** Legal deliveries per over. */
export const BALLS_PER_OVER = 6;
/** Total overs in a SuperOver match. */
export const TOTAL_OVERS = 5;
/** Total legal balls in one innings. */
export const TOTAL_LEGAL_BALLS = 30;
/** Wickets that end an innings (all out). */
export const ALL_OUT_WICKETS = 10;

/** Clamp a legal-ball count to the valid range [0, 30]. */
function clampLegalBalls(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(Math.floor(value), TOTAL_LEGAL_BALLS);
}

/** Whether the wicket limit has ended the innings. */
function isAllOut(wickets: number): boolean {
  return Number.isFinite(wickets) && Math.floor(wickets) >= ALL_OUT_WICKETS;
}

/** Playable balls remaining in the current innings (always non-negative, max 30). */
export function computeBallsRemaining(state: ScoreboardState): number {
  return isAllOut(state.wickets) ? 0 : TOTAL_LEGAL_BALLS - clampLegalBalls(state.legalBalls);
}

/** Current run rate (runs per over), or null when unavailable or invalid. */
export function computeCurrentRunRate(state: ScoreboardState): number | null {
  if (!Number.isFinite(state.runs) || state.runs < 0) {
    return null;
  }
  const balls = clampLegalBalls(state.legalBalls);
  if (balls === 0) {
    return null;
  }
  return computeRunRate(state.runs, balls);
}

/**
 * Projected total at innings completion, or the final score when all out.
 * Returns null for invalid runs or an ongoing innings without legal deliveries.
 * Uses exact integer ceiling arithmetic for integer run totals
 * to avoid IEEE-754 rounding errors (e.g. Math.ceil((31 / 30) * 30) === 32).
 */
export function computeProjectedTotal(state: ScoreboardState): number | null {
  if (!Number.isFinite(state.runs) || state.runs < 0) {
    return null;
  }
  if (isAllOut(state.wickets)) {
    return state.runs;
  }
  const balls = clampLegalBalls(state.legalBalls);
  if (balls === 0) {
    return null;
  }
  const runs = state.runs;
  const projected = Number.isInteger(runs)
    ? Math.floor((runs * TOTAL_LEGAL_BALLS + balls - 1) / balls)
    : Math.ceil((runs * TOTAL_LEGAL_BALLS) / balls);
  return Math.max(runs, projected);
}

/**
 * Required run rate (runs per over) to reach target from the current position, or null when:
 * - target or runs is missing/non-finite/negative, or
 * - balls remaining <= 0 (innings complete), or
 * - chase is already won (runs >= target, returns null rather than 0).
 */
export function computeRequiredRunRate(
  state: ScoreboardState,
  target: number | null | undefined,
): number | null {
  if (target === null || target === undefined || !Number.isFinite(target)) {
    return null;
  }
  if (!Number.isFinite(state.runs) || state.runs < 0) {
    return null;
  }
  const ballsRemaining = computeBallsRemaining(state);
  if (ballsRemaining <= 0) {
    return null;
  }
  const runsNeeded = target - state.runs;
  if (runsNeeded <= 0) {
    return null;
  }
  return (runsNeeded / ballsRemaining) * BALLS_PER_OVER;
}

/**
 * Build a grammatically correct chase statement for Innings 2.
 * Returns null when the chase cannot be expressed (invalid/missing target or runs,
 * innings complete, or already won).
 */
export function formatChaseStatement(
  state: ScoreboardState,
  target: number | null | undefined,
  battingTeam: string | null | undefined,
): string | null {
  if (target === null || target === undefined || !Number.isFinite(target)) {
    return null;
  }
  if (!Number.isFinite(state.runs) || state.runs < 0) {
    return null;
  }
  const ballsRemaining = computeBallsRemaining(state);
  if (ballsRemaining <= 0) {
    return null;
  }
  const runsNeeded = target - state.runs;
  if (runsNeeded <= 0) {
    return null;
  }

  const team = battingTeam?.trim() || 'Batting side';
  const runNoun = runsNeeded === 1 ? 'run' : 'runs';

  if (ballsRemaining % BALLS_PER_OVER === 0) {
    const oversLeft = ballsRemaining / BALLS_PER_OVER;
    const overNoun = oversLeft === 1 ? 'over' : 'overs';
    return `${team} need ${runsNeeded} ${runNoun} off ${oversLeft.toFixed(1)} ${overNoun}.`;
  }
  const ballNoun = ballsRemaining === 1 ? 'ball' : 'balls';
  return `${team} need ${runsNeeded} ${runNoun} off ${ballsRemaining} ${ballNoun}.`;
}

/**
 * The next upcoming target over number (1-based) per D06/D07, or null when:
 * - legalBalls or wickets is invalid (non-finite or negative),
 * - the innings is complete (all 30 legal balls bowled or all 10 wickets lost), or
 * - the final over (Over 5) is already underway (no Over 6 exists in a 5-over innings).
 */
export function getNextTargetOver(
  legalBalls: number,
  wickets?: number,
): number | null {
  if (
    wickets !== undefined &&
    (!Number.isFinite(wickets) || wickets < 0 || isAllOut(wickets))
  ) {
    return null;
  }
  if (!Number.isFinite(legalBalls) || legalBalls < 0) {
    return null;
  }
  const balls = Math.floor(legalBalls);
  if (balls >= TOTAL_LEGAL_BALLS) {
    return null;
  }
  const nextOver = Math.floor(balls / BALLS_PER_OVER) + 2;
  return nextOver > TOTAL_OVERS ? null : nextOver;
}
