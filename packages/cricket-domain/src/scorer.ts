/**
 * Pure, deterministic, immutable scoring transition (S10, S12, S13).
 *
 * `scoreDelivery` takes the current match state and a supported *proposal*
 * (what the generator or any caller believes the delivery adjudicated),
 * validates it, applies the cricket rules, and returns the canonical credited
 * delivery, the new state and structured closure facts. The input is never
 * mutated (S10, CRIC-041); a rejected proposal returns the original state
 * unchanged and no facts (S02, CRIC-030).
 *
 * `applyCredited` applies an already-canonical credited delivery — this is the
 * replay input (T15): reconstruction runs the same credit application from
 * the saved initial configuration, with no fresh RNG and no double
 * adjudication (S12). The credit rule (terminal-cutoff handling, S05/S12)
 * lives in exactly one place so live scoring and replay cannot drift.
 *
 * `advanceInnings` is the separate S07/S13 step: the innings-1 terminal
 * snapshot is preserved in `completedInnings` before innings 2 is
 * initialized with the chase target (S05).
 */
import {
  BALLS_PER_INNINGS,
  LEGAL_BALLS_PER_OVER,
  MAX_WICKETS,
  TEAM_SIZE,
  bowlerForOver,
  createInningsState,
} from './state.js';
import type {
  AdvanceResult,
  BatterStat,
  CompletedInnings,
  CreditedDelivery,
  DismissalType,
  DeliveryProposal,
  InningsClosure,
  InningsState,
  MatchState,
  OverClosure,
  Qualifier,
  RejectionReason,
  TransitionFacts,
  TransitionResult,
} from './types.js';

const LEGAL_RUNS: readonly number[] = [0, 1, 2, 3, 4, 6];
const NOBALL_BAT_RUNS: readonly number[] = [0, 1, 2, 3, 4, 6];
const DISMISSALS: readonly DismissalType[] = ['bowled', 'caught', 'lbw'];

/** Exact own-key set for each supported proposal kind (S02, ASM-17). */
const PROPOSAL_KEYS = {
  legal: ['kind', 'runs', 'qualifyingBoundary'],
  wide: ['kind'],
  noball: ['kind', 'batRuns', 'qualifyingBoundary'],
  wicket: ['kind', 'dismissal'],
} as const;

function hasUnexpectedKeys(proposal: object, allowed: readonly string[]): boolean {
  for (const key of Object.keys(proposal)) {
    if (!allowed.includes(key)) return true;
  }
  return false;
}

/** Expected number of completed-innings snapshots a state must carry. */
function expectedCompletedInnings(state: MatchState): number {
  // A match result exists only after innings 2 (S05). Innings 1 never
  // contributes a result snapshot; a just-completed innings 1 awaiting
  // `advanceInnings` carries exactly one snapshot and is not terminal (S13).
  if (state.inningsNumber === 2) return state.result ? 2 : 1;
  if (state.completedInnings.length === 1 && !state.result) return 1;
  return 0;
}

/** Validate the incoming state before trusting it (malformed_state guard).
 *  Returns null when consistent, or a short description when not. The scorer
 *  must not build on top of a state that has diverged from its history
 *  (T15: a mismatch halts rather than silently correcting). */
export function statePreconditionError(state: MatchState): string | null {
  const inn = state.innings;
  const config = state.config;
  if (!config || !Array.isArray(config.teams) || config.teams.length !== 2) {
    return 'match config missing or malformed';
  }
  for (const team of config.teams) {
    if (team.battingOrder.length !== TEAM_SIZE || team.bowlingOrder.length < 1) {
      return 'team roster malformed';
    }
  }
  const inBattingOrder = new Set(config.teams[state.battingTeam].battingOrder);
  if (!inBattingOrder.has(inn.striker) || !inBattingOrder.has(inn.nonStriker)) {
    return 'striker or non-striker not in the batting order';
  }
  if (inn.striker === inn.nonStriker) {
    return 'striker and non-striker are the same player';
  }
  if (inn.wickets > MAX_WICKETS || inn.legalBalls > BALLS_PER_INNINGS) {
    return 'wicket or legal-ball count beyond the format limit';
  }
  const batterTotal = Object.values(inn.batterStats).reduce((sum, b) => sum + b.runs, 0);
  if (inn.teamRuns !== batterTotal + inn.extras) {
    return 'team runs do not equal batter runs plus extras';
  }
  if (inn.currentOverLegalBalls !== inn.legalBalls % LEGAL_BALLS_PER_OVER) {
    return 'current-over legal-ball count inconsistent with the innings count';
  }
  if (inn.currentOverIndex !== Math.floor(inn.legalBalls / LEGAL_BALLS_PER_OVER)) {
    return 'current-over index inconsistent with the innings count';
  }
  // A wicket brings in the next batter only for the first nine; the tenth
  // wicket has no replacement (INNI-019), so nextBatterIndex plateaus at
  // 2 + 9 = 11. Hence the invariant is 2 + min(wickets, 9), not 2 + wickets.
  if (inn.nextBatterIndex !== 2 + Math.min(inn.wickets, MAX_WICKETS - 1)) {
    return 'next-batter index inconsistent with wickets';
  }
  if (inn.bowler !== bowlerForOver(config, state.battingTeam, inn.currentOverIndex)) {
    return 'bowler not the designated bowler for the current over';
  }
  if (state.inningsNumber === 1 && state.result) {
    return 'a match result cannot exist before innings 2';
  }
  if (state.completedInnings.length !== expectedCompletedInnings(state)) {
    return 'completed-innings snapshot count inconsistent with innings number and result';
  }
  if (inn.isChase) {
    const t1 = state.completedInnings[0]?.teamRuns;
    if (t1 === undefined || inn.target !== t1 + 1) {
      return 'chase target not first-innings total plus one';
    }
  }
  return null;
}

/** The result of rejecting a delivery: original state, no facts, a reason. */
function rejected(state: MatchState, rejection: RejectionReason): TransitionResult {
  return { ok: false, state, facts: null, rejection };
}

/** Structural validation of a supported proposal (S02 boundary validation,
 *  S12). Returns null when valid, or a description of the inconsistency. */
function proposalError(proposal: DeliveryProposal): string | null {
  if (typeof proposal !== 'object' || proposal === null || typeof proposal.kind !== 'string') {
    return 'proposal is not an object with a kind';
  }
  // A dismissal may only accompany a legal wicket delivery. A no-ball plus a
  // confirmed dismissal (K14) or any stray dismissal field is structurally
  // invalid, not merely unsupported.
  const strayDismissal =
    'dismissal' in proposal &&
    (proposal as { dismissal?: unknown }).dismissal !== undefined &&
    proposal.kind !== 'wicket';
  if (strayDismissal) {
    return 'dismissal field on a non-wicket delivery (e.g. no-ball with a confirmed dismissal, K14)';
  }
  switch (proposal.kind) {
    case 'legal': {
      const p = proposal;
      if (hasUnexpectedKeys(p, PROPOSAL_KEYS.legal)) {
        return 'legal proposal has unexpected fields';
      }
      if (!LEGAL_RUNS.includes(p.runs)) return 'legal runs must be 0/1/2/3/4/6';
      if (typeof p.qualifyingBoundary !== 'boolean') {
        return 'qualifyingBoundary must be a boolean';
      }
      if (p.runs < 4 && p.qualifyingBoundary) {
        return 'qualifyingBoundary may only be set on runs 4 or 6';
      }
      return null;
    }
    case 'noball': {
      const p = proposal;
      if (hasUnexpectedKeys(p, PROPOSAL_KEYS.noball)) {
        return 'no-ball proposal has unexpected fields';
      }
      if (!NOBALL_BAT_RUNS.includes(p.batRuns)) return 'no-ball bat runs must be 0/1/2/3/4/6';
      if (typeof p.qualifyingBoundary !== 'boolean') {
        return 'qualifyingBoundary must be a boolean';
      }
      if (p.batRuns < 4 && p.qualifyingBoundary) {
        return 'qualifyingBoundary may only be set on no-ball bat runs 4 or 6';
      }
      return null;
    }
    case 'wicket':
      if (hasUnexpectedKeys(proposal, PROPOSAL_KEYS.wicket)) {
        return 'wicket proposal has unexpected fields';
      }
      if (!DISMISSALS.includes(proposal.dismissal)) {
        return 'dismissal must be bowled, caught or lbw';
      }
      return null;
    case 'wide':
      if (hasUnexpectedKeys(proposal, PROPOSAL_KEYS.wide)) {
        return 'wide proposal has unexpected fields';
      }
      return null;
    default:
      // An out-of-vocabulary kind falls through to the unsupported rejection
      // in `scoreDelivery` (S02: valid cricket, not implemented in Option A).
      return null;
  }
}

/**
 * The core credit application shared by live scoring and replay (S12/T15):
 * apply one canonical credited delivery to the innings and compute every
 * closure fact. Never mutates `state`; returns a fresh state and facts.
 */
function applyCredit(state: MatchState, credit: CreditedDelivery): TransitionResult {
  const innings = state.innings;
  const config = state.config;

  // Deep-copy the pieces we touch so the caller's graph is untouched (CRIC-041).
  const batterStats: Record<string, BatterStat> = {};
  for (const [id, b] of Object.entries(innings.batterStats)) {
    batterStats[id] = { runs: b.runs, dismissed: b.dismissed };
  }

  const teamRuns = innings.teamRuns + credit.teamDelta;
  const extras = innings.extras + credit.extrasDelta;
  let wickets = innings.wickets;
  let legalBalls = innings.legalBalls;
  let currentOverLegalBalls = innings.currentOverLegalBalls;

  let striker = credit.striker;
  let nonStriker = innings.nonStriker;
  let nextBatterIndex = innings.nextBatterIndex;

  const teamBattingOrder = config.teams[state.battingTeam].battingOrder;

  // Batter credit and dismissal (attribution is pre-effect: credit.striker
  // is the batter who faced this delivery, S13).
  if (credit.batterDelta > 0) {
    batterStats[credit.striker]!.runs += credit.batterDelta;
  }
  let hadWicket = false;
  if (credit.dismissal !== undefined) {
    batterStats[credit.striker]!.dismissed = true;
    wickets += 1;
    hadWicket = true;
    if (wickets < MAX_WICKETS) {
      // S03 / K12: the next batter in the fixed batting order takes strike
      // (the new batter *faces*); the surviving non-striker remains on the
      // crease. The end-of-over rotation below may then change who faces the
      // next over (K18).
      const incoming = teamBattingOrder[nextBatterIndex]!;
      striker = incoming;
      nextBatterIndex += 1;
    }
    // Tenth wicket: no replacement batter exists; the innings ends and the
    // surviving batter's placement is irrelevant (INNI-019).
  }

  // Odd completed physical running runs swap ends (S03, CRIC-014); penalties
  // alone never do (CRIC-016), and neither do boundaries (CRIC-015). A wicket
  // ball carries no completed running runs, so it never swaps via running.
  const runningEndsSwap =
    !hadWicket && credit.qualifier === 'running' && credit.batterDelta % 2 === 1;

  const isLegal = credit.legalBall;
  if (isLegal) {
    legalBalls += 1;
    currentOverLegalBalls += 1;
  }

  // Innings termination (D03, S05): a successful chase (reached exactly or
  // overshot by a qualifying boundary), ten wickets, or the 30-ball limit.
  const chaseTarget = innings.target;
  const chaseReached = innings.isChase && chaseTarget !== undefined && teamRuns >= chaseTarget;
  let inningsReason: InningsClosure['reason'] | null = null;
  if (chaseReached) inningsReason = 'chase_reached';
  else if (wickets === MAX_WICKETS) inningsReason = 'all_out';
  else if (isLegal && legalBalls === BALLS_PER_INNINGS) inningsReason = 'over_limit';
  const inningsEnded = inningsReason !== null;

  // Over completion: only legal balls count (S04/S12). An over that reached
  // six legal balls is "completed" even when the innings/match ended on that
  // delivery (K28); an over short of six is "early_closed" (INNI-018/019).
  const overFull = isLegal && currentOverLegalBalls === LEGAL_BALLS_PER_OVER;
  const overClosed = overFull || inningsEnded;

  // Odd running-run swap on this delivery (K16: on ball 6 it cancels with the
  // end-of-over rotation that follows).
  if (runningEndsSwap) {
    const t = striker;
    striker = nonStriker;
    nonStriker = t;
  }
  // End-of-over strike rotation (S03, K12/K18): whenever the over reaches six
  // legal balls and the innings continues, the ends change — including after a
  // wicket ball, so the surviving batter faces the next over and the new
  // batter is at the other end (K18: "B faces next, C at the other end").
  if (overFull && !inningsEnded) {
    const t = striker;
    striker = nonStriker;
    nonStriker = t;
  }

  // Closure facts (S13): exactly one settlement-triggering closure per
  // started over. Actual runs include extras (D09); no second closure when
  // an innings/match termination coincides with over completion.
  const actualOverRuns = innings.currentOverRuns + credit.teamDelta;
  const legalBallsAfter = isLegal ? innings.currentOverLegalBalls + 1 : innings.currentOverLegalBalls;
  const over: OverClosure | null = overClosed
    ? {
        overIndex: innings.currentOverIndex,
        kind: overFull ? 'completed' : 'early_closed',
        actualRuns: actualOverRuns,
        legalBalls: legalBallsAfter,
      }
    : null;

  // Match completion: only a second-innings termination decides the result
  // (S05, INNI-008/009/010).
  let result: MatchState['result'] | undefined;
  let match: TransitionFacts['match'] = null;
  if (inningsEnded && state.inningsNumber === 2) {
    const t1 = state.completedInnings[0]!.teamRuns;
    if (inningsReason === 'chase_reached') {
      result = {
        type: 'wickets',
        winner: state.battingTeam,
        margin: MAX_WICKETS - wickets,
      };
    } else if (teamRuns < t1) {
      result = {
        type: 'runs',
        winner: (1 - state.battingTeam) as 0 | 1,
        margin: t1 - teamRuns,
      };
    } else {
      result = { type: 'tie' };
    }
    match = { result, innings1Runs: t1, innings2Runs: teamRuns };
  }

  const inningsClosure: InningsClosure | null = inningsReason === null
    ? null
    : {
        inningsNumber: state.inningsNumber,
        teamRuns,
        wickets,
        extras,
        legalBalls,
        reason: inningsReason,
        ...(state.inningsNumber === 2 && chaseTarget !== undefined ? { target: chaseTarget } : {}),
      };

  const completedInnings: readonly CompletedInnings[] =
    inningsReason === null
      ? state.completedInnings
      : [
          ...state.completedInnings,
          {
            inningsNumber: state.inningsNumber,
            battingTeam: state.battingTeam,
            teamRuns,
            wickets,
            extras,
            legalBalls,
            reason: inningsReason,
          },
        ];

  const nextInnings: InningsState = {
    ...innings,
    teamRuns,
    wickets,
    extras,
    legalBalls,
    striker,
    nonStriker,
    bowler: overFull ? bowlerForOver(config, state.battingTeam, innings.currentOverIndex + 1) : innings.bowler,
    batterStats,
    nextBatterIndex,
    currentOverIndex: overFull ? innings.currentOverIndex + 1 : innings.currentOverIndex,
    currentOverRuns: overFull ? 0 : actualOverRuns,
    currentOverLegalBalls: overFull ? 0 : legalBallsAfter,
    isChase: innings.isChase,
  };
  if (innings.target !== undefined) nextInnings.target = innings.target;

  const next: MatchState = {
    config: state.config,
    inningsNumber: state.inningsNumber,
    battingTeam: state.battingTeam,
    innings: nextInnings,
    completedInnings,
    ...(result ? { result } : {}),
    lastDelivery: credit,
  };

  const facts: TransitionFacts = {
    delivery: credit,
    over,
    innings: inningsClosure,
    match,
  };

  return { ok: true, state: next, facts };
}

/**
 * The pure scoring transition (S10). Validates the state and proposal,
 * applies the terminal-cutoff credit rule (S05/S12) to produce the canonical
 * credited delivery, and applies it.
 */
export function scoreDelivery(state: MatchState, proposal: DeliveryProposal): TransitionResult {
  const precondition = statePreconditionError(state);
  if (precondition) return rejected(state, 'malformed_state');
  if (state.result) return rejected(state, 'match_complete');
  if (state.inningsNumber === 1 && state.completedInnings.length >= 1) {
    return rejected(state, 'innings_complete');
  }

  const perr = proposalError(proposal);
  if (perr) return rejected(state, 'invalid_delivery');
  // An out-of-vocabulary `kind` is valid cricket but unsupported in the
  // Option A baseline (S02): a distinct reason, state unchanged.
  if (!['legal', 'wide', 'noball', 'wicket'].includes(proposal.kind)) {
    return rejected(state, 'unsupported_delivery');
  }

  const credit = creditFromProposal(state, proposal);
  return applyCredit(state, credit);
}

/**
 * Apply a canonical credited delivery (replay input, T15). Validates that
 * the credit is structurally canonical and consistent with the state; does
 * not re-run the generator or re-adjudicate (S12, S06).
 */
export function applyCredited(state: MatchState, credit: CreditedDelivery): TransitionResult {
  const precondition = statePreconditionError(state);
  if (precondition) return rejected(state, 'malformed_state');
  if (state.result) return rejected(state, 'match_complete');
  if (state.inningsNumber === 1 && state.completedInnings.length >= 1) {
    return rejected(state, 'innings_complete');
  }
  if (credit.teamDelta !== credit.batterDelta + credit.extrasDelta) {
    return rejected(state, 'invalid_delivery');
  }
  if (credit.teamDelta < 0 || credit.batterDelta < 0 || credit.extrasDelta < 0) {
    return rejected(state, 'invalid_delivery');
  }
  if (!credit.legalBall && credit.dismissal !== undefined) {
    return rejected(state, 'invalid_delivery');
  }
  if (credit.isChaseEnded !== undefined) {
    // A canonical credit must agree with what the totals actually say:
    // the chase ends exactly when the post-credit total reaches the target.
    const target = state.innings.target;
    const reached =
      target !== undefined && state.innings.teamRuns + credit.teamDelta >= target;
    if (Boolean(credit.isChaseEnded) !== reached) {
      return rejected(state, 'invalid_delivery');
    }
  }
  return applyCredit(state, credit);
}

/**
 * Compute the canonical credited delivery from a proposal, applying the
 * terminal-cutoff credit rule (S12). This is the single place the credit
 * decision is made: the generator's proposal is *not* necessarily the
 * credited delivery at a terminal boundary.
 */
function creditFromProposal(state: MatchState, proposal: DeliveryProposal): CreditedDelivery {
  const innings = state.innings;

  let teamDelta: number;
  let batterDelta: number;
  let extrasDelta: number;
  let qualifier: Qualifier;
  let dismissal: DismissalType | undefined;
  let legalBall: boolean;

  switch (proposal.kind) {
    case 'wide':
      teamDelta = 1;
      batterDelta = 0;
      extrasDelta = 1;
      qualifier = 'none';
      legalBall = false;
      break;
    case 'noball': {
      const br = proposal.batRuns;
      batterDelta = br;
      extrasDelta = 1;
      teamDelta = br + 1;
      qualifier =
        br >= 4 ? (proposal.qualifyingBoundary ? 'boundary' : 'running') : br > 0 ? 'running' : 'none';
      legalBall = false;
      break;
    }
    case 'wicket':
      teamDelta = 0;
      batterDelta = 0;
      extrasDelta = 0;
      qualifier = 'none';
      dismissal = proposal.dismissal;
      legalBall = true;
      break;
    case 'legal': {
      const runs = proposal.runs;
      batterDelta = runs;
      teamDelta = runs;
      extrasDelta = 0;
      qualifier =
        runs === 4 || runs === 6
          ? proposal.qualifyingBoundary
            ? 'boundary'
            : 'running'
          : runs > 0
            ? 'running'
            : 'none';
      legalBall = true;
      break;
    }
    default:
      throw new TypeError('unreachable: unsupported proposal kind');
  }

  // Terminal-cutoff credit rule (S12 witnesses, K25–K28, INNI-004–006):
  // - if the penalty/extras alone reach the target, the match ends before
  //   any subsequent batting action is credited (winning wide or no-ball:
  //   credit exactly the needed penalty runs, no batter runs);
  // - a qualifying boundary is the winning event and is credited in full,
  //   even past the target (K27);
  // - other physical running runs are truncated to exactly what wins
  //   (proposed three running runs with one needed credits one).
  let isChaseEnded = false;
  const target = innings.target;
  if (innings.isChase && target !== undefined) {
    const need = target - innings.teamRuns;
    if (need > 0) {
      if (extrasDelta >= need) {
        // The penalty alone wins (K25/K26, INNI-004/006/018).
        isChaseEnded = true;
        batterDelta = 0;
        extrasDelta = need;
        teamDelta = need;
      } else if (qualifier === 'boundary') {
        // Full boundary credit, overshoot allowed (K27, INNI-005).
        isChaseEnded = teamDelta >= need;
      } else if (teamDelta >= need) {
        isChaseEnded = true;
        batterDelta = need - extrasDelta;
        teamDelta = need;
      }
      // A truncated credit that no longer carries any batter runs is no
      // longer a running/boundary event: restate the qualifier honestly.
      if (isChaseEnded && batterDelta === 0) qualifier = 'none';
    }
  }

  const credit: CreditedDelivery = {
    matchId: state.config.matchId,
    inningsNumber: state.inningsNumber,
    overIndex: innings.currentOverIndex,
    striker: innings.striker,
    bowler: innings.bowler,
    deliveryType: proposal.kind,
    legalBall,
    teamDelta,
    batterDelta,
    extrasDelta,
    qualifier,
  };
  if (dismissal !== undefined) credit.dismissal = dismissal;
  if (isChaseEnded) credit.isChaseEnded = true;
  return credit;
}

/**
 * Advance from a completed innings 1 to innings 2 (S05, S07, S13). The
 * terminal innings-1 snapshot is already preserved in `completedInnings`;
 * this initializes the chase from a fresh innings state with the target.
 */
export function advanceInnings(state: MatchState): AdvanceResult {
  if (state.result) return { ok: false, state, rejection: 'match_complete' };
  if (state.inningsNumber !== 1) return { ok: false, state, rejection: 'not_first_innings' };
  if (state.completedInnings.length < 1) return { ok: false, state, rejection: 'innings_not_complete' };
  const target = state.completedInnings[0]!.teamRuns + 1;
  const battingTeam = (1 - state.battingTeam) as 0 | 1;
  const next: MatchState = {
    config: state.config,
    inningsNumber: 2,
    battingTeam,
    innings: createInningsState(state.config, 2, battingTeam, target),
    completedInnings: state.completedInnings,
  };
  return { ok: true, state: next };
}
