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
  BOWLERS_PER_TEAM,
  LEGAL_BALLS_PER_OVER,
  MAX_WICKETS,
  OVERS_PER_INNINGS,
  TEAM_SIZE,
  bowlerForOver,
  expectedOverPosition,
} from './state.js';
import type { MatchState } from './types.js';

/**
 * Return a list of violated state invariants for `state` (empty when
 * consistent). Intended to be asserted empty after every accepted delivery
 * and over/innings/match closure (V12, T15 cadence). Malformed external
 * state must produce violation strings rather than throw (ASM-48).
 */
export function invariantViolations(state: MatchState): string[] {
  const v: string[] = [];
  const inn = state.innings;
  const config = state.config;

  if (!inn || !config || !Array.isArray(config.teams) || config.teams.length !== 2) {
    v.push('CRIC-003: match config or innings is missing or malformed');
    return v;
  }
  if (state.battingTeam !== 0 && state.battingTeam !== 1) {
    v.push('CRIC-003: batting team index is not 0 or 1');
    return v;
  }

  const battingTeam = config.teams[state.battingTeam];
  const fieldingTeam = config.teams[(1 - state.battingTeam) as 0 | 1];
  if (!battingTeam || !fieldingTeam) {
    v.push('CRIC-003: batting or fielding team is missing');
    return v;
  }

  // Roster lengths (D01/S01) and INNI-015: the two batting sides share no player.
  for (const [label, team] of [
    ['batting', battingTeam],
    ['fielding', fieldingTeam],
  ] as const) {
    if (!Array.isArray(team.battingOrder) || team.battingOrder.length !== TEAM_SIZE) {
      v.push(`INNI-015: ${label} batting order length is not ${TEAM_SIZE}`);
    }
    if (!Array.isArray(team.bowlingOrder) || team.bowlingOrder.length !== BOWLERS_PER_TEAM) {
      v.push(`CRIC-036: ${label} bowling order length is not ${BOWLERS_PER_TEAM}`);
    }
  }
  if (Array.isArray(config.teams[0]?.battingOrder) && Array.isArray(config.teams[1]?.battingOrder)) {
    const first = new Set(config.teams[0].battingOrder);
    for (const id of config.teams[1].battingOrder) {
      if (first.has(id)) {
        v.push(`INNI-015: player ${id} appears in both batting orders`);
        break;
      }
    }
  }

  const battingTeamOrder = Array.isArray(battingTeam.battingOrder) ? battingTeam.battingOrder : [];
  const batterStats = inn.batterStats && typeof inn.batterStats === 'object' ? inn.batterStats : null;
  if (!batterStats) {
    v.push('CRIC-022: batterStats is missing');
  }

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
  if (batterStats) {
    for (const [id, b] of Object.entries(batterStats)) {
      if (!b || !Number.isInteger(b.runs) || b.runs < 0) {
        v.push(`CRIC-003: batter ${id} runs is not a nonnegative integer`);
      }
    }
  }

  // CRIC-004: team runs equal individual batter runs plus extras.
  const batterTotal = batterStats
    ? Object.values(batterStats).reduce((s, b) => s + (b?.runs ?? 0), 0)
    : 0;
  if (inn.teamRuns !== batterTotal + inn.extras) {
    v.push('CRIC-004: team runs do not equal batter runs plus extras');
  }
  if (inn.extras > inn.teamRuns) {
    v.push('CRIC-004: extras exceed team runs');
  }
  if (inn.currentOverRuns > inn.teamRuns) {
    v.push('CRIC-004: current-over runs exceed team runs');
  }

  // CRIC-005 / INNI-001: wickets never exceed ten.
  if (inn.wickets > MAX_WICKETS) {
    v.push(`CRIC-005: wickets (${inn.wickets}) exceed ${MAX_WICKETS}`);
  }

  // CRIC-034: a five-over innings never exceeds 30 legal balls.
  if (inn.legalBalls > BALLS_PER_INNINGS) {
    v.push(`CRIC-034: legal balls (${inn.legalBalls}) exceed ${BALLS_PER_INNINGS}`);
  }

  // CRIC-007: over position follows legal balls; ball 30 stays at index 4 / 6.
  const inningsComplete =
    inn.wickets === MAX_WICKETS ||
    inn.legalBalls === BALLS_PER_INNINGS ||
    (inn.isChase && inn.target !== undefined && inn.teamRuns >= inn.target);
  const overPos = expectedOverPosition(
    inn.legalBalls,
    inningsComplete,
    state.lastDelivery?.legalBall ??
      (inn.wickets === MAX_WICKETS || inn.currentOverLegalBalls === LEGAL_BALLS_PER_OVER),
  );
  if (inn.currentOverLegalBalls !== overPos.currentOverLegalBalls) {
    v.push('CRIC-007: current-over legal balls inconsistent with the innings count');
  }
  if (inn.currentOverIndex !== overPos.currentOverIndex) {
    v.push('CRIC-007: current-over index inconsistent with the innings count');
  }

  // CRIC-022/023: not-yet-introduced batters have not batted; the two on the
  // crease are distinct and in the batting order.
  if (inn.striker === inn.nonStriker) {
    v.push('CRIC-023: striker and non-striker are the same player');
  }
  if (!battingTeamOrder.includes(inn.striker) || !battingTeamOrder.includes(inn.nonStriker)) {
    v.push('CRIC-022: a batter on the crease is not in the batting order');
  }
  if (inn.nextBatterIndex !== 2 + Math.min(inn.wickets, MAX_WICKETS - 1)) {
    v.push('CRIC-022: next-batter index inconsistent with wickets');
  }
  for (let i = 0; i < battingTeamOrder.length; i++) {
    const id = battingTeamOrder[i]!;
    const stat = batterStats?.[id];
    if (!stat) {
      v.push(`CRIC-022: batterStats missing entry for ${id}`);
      continue;
    }
    const introduced = i < inn.nextBatterIndex;
    if (!introduced && (stat.dismissed || stat.runs !== 0)) {
      v.push(`CRIC-022: batter ${id} not yet introduced but has runs or a dismissal`);
    }
  }
  // CRIC-022: a dismissed batter never re-enters. On the tenth wicket there is
  // no replacement (INNI-019), so the dismissed striker may remain listed.
  if (batterStats && inn.wickets < MAX_WICKETS) {
    for (const id of [inn.striker, inn.nonStriker]) {
      if (batterStats[id]?.dismissed) {
        v.push(`CRIC-022: dismissed batter ${id} is on the crease`);
      }
    }
  }
  if (batterStats && Object.values(batterStats).filter((b) => b?.dismissed).length !== inn.wickets) {
    v.push('CRIC-005: dismissal count does not equal the wicket count');
  }

  // CRIC-025: no batter has more runs than the team total.
  if (batterStats) {
    for (const [id, b] of Object.entries(batterStats)) {
      if (b && b.runs > inn.teamRuns) {
        v.push(`CRIC-025: batter ${id} runs (${b.runs}) exceed team runs (${inn.teamRuns})`);
      }
    }
  }

  // CRIC-036: current bowler is the designated bowler; consecutive overs differ.
  if (Array.isArray(fieldingTeam.bowlingOrder)) {
    if (
      fieldingTeam.bowlingOrder.length === BOWLERS_PER_TEAM &&
      Number.isInteger(inn.currentOverIndex) &&
      inn.currentOverIndex >= 0 &&
      inn.currentOverIndex < OVERS_PER_INNINGS &&
      inn.bowler !== bowlerForOver(config, state.battingTeam, inn.currentOverIndex)
    ) {
      v.push('CRIC-036: bowler is not the designated bowler for the current over');
    }
    const order = fieldingTeam.bowlingOrder;
    for (let i = 0; i < order.length - 1; i++) {
      if (order[i] === order[i + 1]) {
        v.push('CRIC-036: consecutive overs share a designated bowler');
        break;
      }
    }
  }

  // Completed-innings snapshots and result (S05/S13).
  if (!Array.isArray(state.completedInnings)) {
    v.push('INNI-011: completed-innings snapshots are missing or malformed');
  } else if (state.inningsNumber === 1) {
    if (state.result) {
      v.push('INNI-008: a match result cannot exist before innings 2');
    }
    const expected = inningsComplete ? 1 : 0;
    if (state.completedInnings.length !== expected) {
      v.push('INNI-011: completed-innings snapshot count inconsistent with innings 1');
    }
  } else if (state.inningsNumber === 2) {
    const expected = state.result ? 2 : 1;
    if (state.completedInnings.length !== expected) {
      v.push('INNI-011: completed-innings snapshot count inconsistent with innings 2');
    }
    const t1 = state.completedInnings[0]?.teamRuns;
    if (t1 === undefined || inn.target !== t1 + 1) {
      v.push('INNI-003: chase target is not first-innings total plus one');
    }
    if (state.result && !inningsComplete) {
      v.push('INNI-002: match result present before the chase innings ended');
    }
  } else {
    v.push('INNI-014: innings number is not 1 or 2');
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
    if (c.matchId !== config.matchId) {
      v.push('CRIC-031: last delivery matchId does not match the match config');
    }
    const expectLegal = c.deliveryType === 'legal' || c.deliveryType === 'wicket';
    if (c.legalBall !== expectLegal) {
      v.push('CRIC-006: last delivery legalBall flag inconsistent with delivery type');
    }
  }

  return v;
}
