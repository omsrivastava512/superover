/**
 * Domain-invariant checks (V12 invariant-based testing; catalogue CRIC/INNI).
 *
 * These are *state-only* invariants, evaluated after every accepted delivery
 * by tests and by the simulation driver. They are a necessary but not
 * sufficient oracle: they do not by themselves verify individual cricket
 * scoring rules (V12), which the example-based tests do.
 *
 * Each violation string starts with the catalogue invariant ID(s) it encodes,
 * so test failures map straight back to the catalogue.
 */
import {
  BALLS_PER_INNINGS,
  LEGAL_BALLS_PER_OVER,
  MAX_WICKETS,
} from './state.js';
import type { MatchState } from './types.js';

/**
 * Return a list of violated state invariants for `state` (empty when
 * consistent). Intended to be asserted empty after every accepted delivery
 * and over/innings/match closure (V12, T15 cadence).
 */
export function invariantViolations(state: MatchState): string[] {
  const v: string[] = [];
  const inn = state.innings;
  const config = state.config;
  const battingTeamOrder = config.teams[state.battingTeam].battingOrder;

  // CRIC-003: all components are nonnegative integers.
  const ints = [
    inn.teamRuns,
    inn.wickets,
    inn.extras,
    inn.legalBalls,
    inn.currentOverIndex,
    inn.currentOverRuns,
    inn.currentOverLegalBalls,
    inn.nextBatterIndex,
  ];
  for (const x of ints) {
    if (!Number.isInteger(x) || x < 0) {
      v.push('CRIC-003: a state component is not a nonnegative integer');
      break;
    }
  }
  for (const [id, b] of Object.entries(inn.batterStats)) {
    if (!Number.isInteger(b.runs) || b.runs < 0) {
      v.push(`CRIC-003: batter ${id} runs is not a nonnegative integer`);
    }
  }

  // CRIC-004: team runs equal individual batter runs plus extras.
  const batterTotal = Object.values(inn.batterStats).reduce((s, b) => s + b.runs, 0);
  if (inn.teamRuns !== batterTotal + inn.extras) {
    v.push('CRIC-004: team runs do not equal batter runs plus extras');
  }

  // CRIC-005 / INNI-001: wickets never exceed ten.
  if (inn.wickets > MAX_WICKETS) {
    v.push(`CRIC-005: wickets (${inn.wickets}) exceed ${MAX_WICKETS}`);
  }

  // CRIC-034: a five-over innings never exceeds 30 legal balls.
  if (inn.legalBalls > BALLS_PER_INNINGS) {
    v.push(`CRIC-034: legal balls (${inn.legalBalls}) exceed ${BALLS_PER_INNINGS}`);
  }

  // CRIC-007: the within-over remainder is 0..5 (a full over is reset).
  if (inn.currentOverLegalBalls !== inn.legalBalls % LEGAL_BALLS_PER_OVER || inn.currentOverLegalBalls > LEGAL_BALLS_PER_OVER - 1) {
    v.push('CRIC-007: current-over legal balls inconsistent with the innings count');
  }

  // CRIC-022/023: not-yet-introduced batters have not batted; the two on the
  // crease are distinct and in the batting order.
  const onCrease = new Set([inn.striker, inn.nonStriker]);
  if (inn.striker === inn.nonStriker) {
    v.push('CRIC-023: striker and non-striker are the same player');
  }
  if (!battingTeamOrder.includes(inn.striker) || !battingTeamOrder.includes(inn.nonStriker)) {
    v.push('CRIC-022: a batter on the crease is not in the batting order');
  }
  for (let i = 0; i < battingTeamOrder.length; i++) {
    const id = battingTeamOrder[i]!;
    const introduced = i < inn.nextBatterIndex;
    const stat = inn.batterStats[id]!;
    if (!introduced && (stat.dismissed || stat.runs !== 0)) {
      v.push(`CRIC-022: batter ${id} not yet introduced but has runs or a dismissal`);
    }
  }
  if (Object.values(inn.batterStats).filter((b) => b.dismissed).length !== inn.wickets) {
    v.push('CRIC-005: dismissal count does not equal the wicket count');
  }

  // CRIC-025: no batter has more runs than the team total.
  for (const [id, b] of Object.entries(inn.batterStats)) {
    if (b.runs > inn.teamRuns) {
      v.push(`CRIC-025: batter ${id} runs (${b.runs}) exceed team runs (${inn.teamRuns})`);
    }
  }

  // The canonical credit must satisfy the decomposition at all times.
  if (state.lastDelivery) {
    const c = state.lastDelivery;
    if (c.teamDelta !== c.batterDelta + c.extrasDelta) {
      v.push('CRIC-002: last delivery credit does not decompose into batter + extras');
    }
    if (c.teamDelta < 0 || c.batterDelta < 0 || c.extrasDelta < 0) {
      v.push('CRIC-003: last delivery credit has a negative component');
    }
  }

  return v;
}
