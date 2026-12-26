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
  BOWLERS_PER_TEAM,
  LEGAL_BALLS_PER_OVER,
  MAX_WICKETS,
  TEAM_SIZE,
  bowlerForOver,
  cloneMatchConfig,
  createInningsState,
  expectedOverPosition,
  matchConfigError,
} from './state.js';
import type {
  AdvanceResult,
  BatterStat,
  CompletedInnings,
  CreditedDelivery,
  DeliveryType,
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
  const configErr = matchConfigError(config);
  if (configErr) return configErr;
  if (state.inningsNumber !== 1 && state.inningsNumber !== 2) {
    return 'innings number is not 1 or 2';
  }
  if (state.battingTeam !== 0 && state.battingTeam !== 1) {
    return 'batting team index is not 0 or 1';
  }
  for (const team of config.teams) {
    if (team.battingOrder.length !== TEAM_SIZE || team.bowlingOrder.length !== BOWLERS_PER_TEAM) {
      return 'team roster malformed';
    }
  }
  const battingIds = config.teams[state.battingTeam].battingOrder;
  for (const id of battingIds) {
    if (inn.batterStats[id] === undefined) return 'batterStats missing a batting-order player';
  }
  const inBattingOrder = new Set(config.teams[state.battingTeam].battingOrder);
  if (!inBattingOrder.has(inn.striker) || !inBattingOrder.has(inn.nonStriker)) {
    return 'striker or non-striker not in the batting order';
  }
  if (inn.striker === inn.nonStriker) {
    return 'striker and non-striker are the same player';
  }
  if (!Number.isInteger(inn.legalBalls) || inn.legalBalls < 0) {
    return 'legal-ball count must be a nonnegative integer';
  }
  if (inn.wickets > MAX_WICKETS || inn.legalBalls > BALLS_PER_INNINGS) {
    return 'wicket or legal-ball count beyond the format limit';
  }
  const batterTotal = Object.values(inn.batterStats).reduce((sum, b) => sum + b.runs, 0);
  if (inn.teamRuns !== batterTotal + inn.extras) {
    return 'team runs do not equal batter runs plus extras';
  }
  const inningsComplete =
    inn.wickets === MAX_WICKETS ||
    inn.legalBalls === BALLS_PER_INNINGS ||
    (inn.isChase && inn.target !== undefined && inn.teamRuns >= inn.target);
  // Without delivery history, the terminal scorecard distinguishes a full over from a winning extra in the next over.
  const overPos = expectedOverPosition(
    inn.legalBalls,
    inningsComplete,
    state.lastDelivery?.legalBall ??
      (inn.wickets === MAX_WICKETS || inn.currentOverLegalBalls === LEGAL_BALLS_PER_OVER),
  );
  if (inn.currentOverLegalBalls !== overPos.currentOverLegalBalls) {
    return 'current-over legal-ball count inconsistent with the innings count';
  }
  if (inn.currentOverIndex !== overPos.currentOverIndex) {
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
      // Later S14 / calibration: non-boundary no-ball 4s and 6s are excluded.
      if ((p.batRuns === 4 || p.batRuns === 6) && !p.qualifyingBoundary) {
        return 'no-ball 4 or 6 must be a qualifying boundary';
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
  // end-of-over rotation that follows when the innings continues).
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
      ? state.completedInnings.map((snap) => ({ ...snap }))
      : [
          ...state.completedInnings.map((snap) => ({ ...snap })),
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

  // A completed over advances only when the innings continues. Ball 30 stays
  // on over index 4 with 6 balls, and the fifth bowler remains (ASM-45).
  const advanceOver = overFull && !inningsEnded;
  const nextInnings: InningsState = {
    ...innings,
    teamRuns,
    wickets,
    extras,
    legalBalls,
    striker,
    nonStriker,
    bowler: advanceOver ? bowlerForOver(config, state.battingTeam, innings.currentOverIndex + 1) : innings.bowler,
    batterStats,
    nextBatterIndex,
    currentOverIndex: advanceOver ? innings.currentOverIndex + 1 : innings.currentOverIndex,
    currentOverRuns: advanceOver ? 0 : actualOverRuns,
    currentOverLegalBalls: advanceOver ? 0 : legalBallsAfter,
    isChase: innings.isChase,
  };
  if (innings.target !== undefined) nextInnings.target = innings.target;

  const next: MatchState = {
    config: cloneMatchConfig(state.config),
    inningsNumber: state.inningsNumber,
    battingTeam: state.battingTeam,
    innings: nextInnings,
    completedInnings,
    ...(result ? { result: { ...result } } : {}),
    lastDelivery: { ...credit },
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

  if (typeof proposal !== 'object' || proposal === null || typeof proposal.kind !== 'string') {
    return rejected(state, 'invalid_delivery');
  }
  // Unsupported vocabulary is classified before structural checks (ASM-16).
  if (!['legal', 'wide', 'noball', 'wicket'].includes(proposal.kind)) {
    return rejected(state, 'unsupported_delivery');
  }
  const perr = proposalError(proposal);
  if (perr) return rejected(state, 'invalid_delivery');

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
  if (creditedRecordError(state, credit) !== null) {
    return rejected(state, 'invalid_delivery');
  }
  return applyCredit(state, credit);
}

const DELIVERY_TYPES: readonly DeliveryType[] = ['legal', 'wide', 'noball', 'wicket'];
const QUALIFIERS: readonly Qualifier[] = ['none', 'running', 'boundary'];

/** Structural + contextual checks for a replay credit (ASM-03). Replay still
 *  owns over/bowler attribution; this door must refuse a bad record cleanly
 *  instead of crashing or applying nonsense. */
function creditedRecordError(state: MatchState, credit: CreditedDelivery): string | null {
  if (typeof credit !== 'object' || credit === null) return 'credit is not an object';
  if (credit.matchId !== state.config.matchId) return 'matchId disagrees with state';
  if (credit.inningsNumber !== 1 && credit.inningsNumber !== 2) return 'inningsNumber must be 1 or 2';
  if (credit.inningsNumber !== state.inningsNumber) return 'inningsNumber disagrees with state';
  if (!Number.isInteger(credit.overIndex) || credit.overIndex < 0) return 'overIndex must be a nonnegative integer';
  if (typeof credit.striker !== 'string' || credit.striker !== state.innings.striker) {
    return 'striker disagrees with state';
  }
  if (state.innings.batterStats[credit.striker] === undefined) return 'striker is not in batter stats';
  if (typeof credit.bowler !== 'string' || credit.bowler !== state.innings.bowler) {
    return 'bowler disagrees with state';
  }
  if (credit.overIndex !== state.innings.currentOverIndex) return 'overIndex disagrees with state';
  if (!DELIVERY_TYPES.includes(credit.deliveryType)) return 'deliveryType is not supported';
  if (typeof credit.legalBall !== 'boolean') return 'legalBall must be a boolean';
  if (!QUALIFIERS.includes(credit.qualifier)) return 'qualifier is not supported';
  if (
    !Number.isInteger(credit.teamDelta) ||
    !Number.isInteger(credit.batterDelta) ||
    !Number.isInteger(credit.extrasDelta)
  ) {
    return 'deltas must be integers';
  }
  if (credit.teamDelta < 0 || credit.batterDelta < 0 || credit.extrasDelta < 0) {
    return 'deltas must be nonnegative';
  }
  if (credit.teamDelta !== credit.batterDelta + credit.extrasDelta) {
    return 'teamDelta must equal batterDelta plus extrasDelta';
  }
  if (credit.dismissal !== undefined && !DISMISSALS.includes(credit.dismissal)) {
    return 'dismissal is not supported';
  }

  const target = state.innings.target;
  const reached =
    state.innings.isChase &&
    target !== undefined &&
    state.innings.teamRuns + credit.teamDelta >= target;

  switch (credit.deliveryType) {
    case 'legal':
      if (!credit.legalBall || credit.extrasDelta !== 0 || credit.dismissal !== undefined) {
        return 'legal credit has illegal extras, ball flag or dismissal';
      }
      if (credit.batterDelta > 6 || (credit.batterDelta === 5 && !reached)) {
        return 'legal credit batterDelta is outside supported range';
      }
      break;
    case 'wide':
      if (credit.legalBall || credit.batterDelta !== 0 || credit.extrasDelta !== 1 || credit.dismissal !== undefined) {
        return 'wide credit is not a canonical wide';
      }
      break;
    case 'noball':
      if (credit.legalBall || credit.extrasDelta !== 1 || credit.dismissal !== undefined) {
        return 'no-ball credit is not a canonical no-ball';
      }
      if (!NOBALL_BAT_RUNS.includes(credit.batterDelta)) {
        return 'no-ball credit batterDelta is outside supported range';
      }
      if ((credit.batterDelta === 4 || credit.batterDelta === 6) && credit.qualifier !== 'boundary') {
        return 'no-ball 4 or 6 credit must be a qualifying boundary';
      }
      break;
    case 'wicket':
      if (
        !credit.legalBall ||
        credit.teamDelta !== 0 ||
        credit.batterDelta !== 0 ||
        credit.extrasDelta !== 0 ||
        credit.dismissal === undefined
      ) {
        return 'wicket credit is not a canonical wicket';
      }
      break;
  }

  if (credit.batterDelta === 0 && credit.qualifier !== 'none') {
    return 'zero batter runs cannot carry a running or boundary qualifier';
  }
  if (credit.qualifier === 'boundary' && credit.batterDelta !== 4 && credit.batterDelta !== 6) {
    return 'boundary qualifier requires 4 or 6 batter runs';
  }
  if (credit.qualifier === 'running' && credit.batterDelta === 0) {
    return 'running qualifier requires batter runs';
  }

  // Winning chase credits must carry isChaseEnded: true; non-winning credits omit it.
  if (reached) {
    if (credit.isChaseEnded !== true) return 'winning chase credit must set isChaseEnded';
  } else if (credit.isChaseEnded !== undefined) {
    return 'isChaseEnded set but the chase is not complete';
  }
  return null;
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
  const precondition = statePreconditionError(state);
  if (precondition) return { ok: false, state, rejection: 'malformed_state' };
  if (state.result) return { ok: false, state, rejection: 'match_complete' };
  if (state.inningsNumber !== 1) return { ok: false, state, rejection: 'not_first_innings' };
  if (state.completedInnings.length < 1) return { ok: false, state, rejection: 'innings_not_complete' };
  const target = state.completedInnings[0]!.teamRuns + 1;
  const battingTeam = (1 - state.battingTeam) as 0 | 1;
  const config = cloneMatchConfig(state.config);
  const next: MatchState = {
    config,
    inningsNumber: 2,
    battingTeam,
    innings: createInningsState(config, 2, battingTeam, target),
    completedInnings: state.completedInnings.map((snap) => ({ ...snap })),
    ...(state.lastDelivery ? { lastDelivery: { ...state.lastDelivery } } : {}),
  };
  return { ok: true, state: next };
}
