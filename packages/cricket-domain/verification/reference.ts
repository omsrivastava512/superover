/**
 * WP4 (T16 Pass 2) — independent reference model.
 *
 * A small, self-contained cricket reducer written by the verification
 * workstream. It recomputes the authoritative innings facts (team runs,
 * wickets, extras, legal-ball count, per-batter runs/dismissals, strike,
 * over position) directly from the approved rules — S03 (strike rotation:
 * odd completed running runs swap; end-of-over rotation when the over
 * completes and the innings continues; the replacement batter faces),
 * S02/S12 (credit decomposition: wide = 1 extra; no-ball = 1 extra + bat
 * runs; legal runs to the batter; wicket = 0 runs + dismissal) and D01/D03
 * (limits) — so it can serve as the *independent oracle* the catalogue asks
 * for: the domain state after any accepted trace must agree with it
 * field-for-field (V03 / T15: replay alone cannot prove scoring
 * correctness because both paths share the engine).
 *
 * The reference models live deliveries and S12 terminal-chase truncation.
 * End-of-over rotation is suppressed when the innings ends on that ball.
 * After 30 legal balls the over position stays at index 4 / 6 balls.
 */
import type { DeliveryProposal, DismissalType } from '../src/index.js';

/** The canonical credit the reference computes for a live proposal. */
export interface RefCredit {
  striker: string;
  batterDelta: number;
  extrasDelta: number;
  teamDelta: number;
  legalBall: boolean;
  dismissal?: DismissalType;
  /** Whether the strike rotates due to completed running runs (S03, CRIC-014). */
  runningEndsSwap: boolean;
}

export interface RefInnings {
  battingOrder: readonly string[];
  /** Per-batter runs; dismissed set kept separately. */
  batterRuns: Record<string, number>;
  dismissed: Set<string>;
  teamRuns: number;
  wickets: number;
  extras: number;
  legalBalls: number;
  /** Index into `battingOrder`: current striker / non-striker / next batter. */
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  /** Team runs credited in the current (partial) over, including extras. */
  currentOverRuns: number;
  inningsEnded: boolean;
  lastLegalBall: boolean;
}

export function newRefInnings(
  battingOrder: readonly string[],
  battingTeamIndex: 0 | 1,
): RefInnings {
  void battingTeamIndex;
  const batterRuns: Record<string, number> = {};
  for (const id of battingOrder) batterRuns[id] = 0;
  return {
    battingOrder,
    batterRuns,
    dismissed: new Set(),
    teamRuns: 0,
    wickets: 0,
    extras: 0,
    legalBalls: 0,
    strikerIdx: 0,
    nonStrikerIdx: 1,
    nextBatterIdx: 2,
    currentOverRuns: 0,
    inningsEnded: false,
    lastLegalBall: false,
  };
}

export interface RefChase {
  teamRuns: number;
  target: number;
}

/** Independently compute the canonical credit for one supported proposal.
 *  When `chase` is supplied, apply the S12 winning-cutoff rules. */
export function refCredit(proposal: DeliveryProposal, striker: string, chase?: RefChase): RefCredit {
  let batterDelta = 0;
  let extrasDelta = 0;
  let teamDelta = 0;
  let legalBall = false;
  let dismissal: DismissalType | undefined;
  let runningEndsSwap = false;
  let qualifyingBoundary = false;

  switch (proposal.kind) {
    case 'wide':
      extrasDelta = 1;
      teamDelta = 1;
      break;
    case 'noball': {
      const br = proposal.batRuns;
      batterDelta = br;
      extrasDelta = 1;
      teamDelta = br + 1;
      qualifyingBoundary = br >= 4 && proposal.qualifyingBoundary;
      // Odd completed running bat-runs rotate (S03); a no-ball boundary does not.
      runningEndsSwap = !qualifyingBoundary && br > 0 && br % 2 === 1;
      break;
    }
    case 'wicket':
      legalBall = true;
      dismissal = proposal.dismissal;
      break;
    case 'legal': {
      const r = proposal.runs;
      batterDelta = r;
      teamDelta = r;
      legalBall = true;
      qualifyingBoundary = (r === 4 || r === 6) && proposal.qualifyingBoundary;
      // Only completed *running* runs rotate (CRIC-014); even counts and
      // boundaries do not (CRIC-015). 4/6 are even, so a legal non-boundary
      // 4/6 still never rotates.
      runningEndsSwap = !qualifyingBoundary && r > 0 && r % 2 === 1;
      break;
    }
  }
  if (chase !== undefined) {
    const need = chase.target - chase.teamRuns;
    if (need > 0) {
      if (extrasDelta >= need) {
        batterDelta = 0;
        extrasDelta = need;
        teamDelta = need;
        runningEndsSwap = false;
      } else if (!qualifyingBoundary && teamDelta >= need) {
        batterDelta = need - extrasDelta;
        teamDelta = need;
        runningEndsSwap = batterDelta > 0 && batterDelta % 2 === 1;
      }
    }
  }
  const credit: RefCredit = {
    striker,
    batterDelta,
    extrasDelta,
    teamDelta,
    legalBall,
    runningEndsSwap,
  };
  if (dismissal !== undefined) credit.dismissal = dismissal;
  return credit;
}

/** Advance the reference innings by one canonical credit. Mirrors S03/S04.
 *  When `inningsEnded` is true, skip end-of-over rotation and over reset. */
export function refAdvance(ref: RefInnings, credit: RefCredit, inningsEnded = false): RefInnings {
  const next: RefInnings = {
    ...ref,
    teamRuns: ref.teamRuns + credit.teamDelta,
    extras: ref.extras + credit.extrasDelta,
    batterRuns: { ...ref.batterRuns },
    dismissed: new Set(ref.dismissed),
  };
  if (credit.batterDelta > 0) {
    next.batterRuns[credit.striker] = (next.batterRuns[credit.striker] ?? 0) + credit.batterDelta;
  }
  let strikerIdx = ref.strikerIdx;
  let nonStrikerIdx = ref.nonStrikerIdx;
  let wickets = ref.wickets;
  let nextBatterIdx = ref.nextBatterIdx;

  if (credit.dismissal !== undefined) {
    next.dismissed.add(credit.striker);
    wickets += 1;
    next.wickets = wickets;
    if (wickets < 10) {
      // The replacement batter takes strike (S03/K12); the survivor stays.
      strikerIdx = nextBatterIdx;
      nextBatterIdx += 1;
    }
  }

  const legalBalls = credit.legalBall ? ref.legalBalls + 1 : ref.legalBalls;
  next.legalBalls = legalBalls;
  next.currentOverRuns = ref.currentOverRuns + credit.teamDelta;

  if (credit.runningEndsSwap && !inningsEnded) {
    const t = strikerIdx;
    strikerIdx = nonStrikerIdx;
    nonStrikerIdx = t;
  }
  const overCompleted = credit.legalBall && legalBalls % 6 === 0;
  if (overCompleted && !inningsEnded) {
    const t = strikerIdx;
    strikerIdx = nonStrikerIdx;
    nonStrikerIdx = t;
    next.currentOverRuns = 0;
  }

  next.strikerIdx = strikerIdx;
  next.nonStrikerIdx = nonStrikerIdx;
  next.nextBatterIdx = nextBatterIdx;
  next.inningsEnded = inningsEnded;
  next.lastLegalBall = credit.legalBall;
  return next;
}

/** Resolve a reference innings to plain field names so a test can diff it
 *  against the domain state directly. */
export function refView(ref: RefInnings) {
  return {
    teamRuns: ref.teamRuns,
    wickets: ref.wickets,
    extras: ref.extras,
    legalBalls: ref.legalBalls,
    striker: ref.battingOrder[ref.strikerIdx]!,
    nonStriker: ref.battingOrder[ref.nonStrikerIdx]!,
    nextBatterIndex: ref.nextBatterIdx,
    currentOverIndex:
      ref.inningsEnded && ref.lastLegalBall && ref.legalBalls > 0 && ref.legalBalls % 6 === 0
        ? ref.legalBalls / 6 - 1
        : Math.floor(ref.legalBalls / 6),
    currentOverLegalBalls:
      ref.inningsEnded && ref.lastLegalBall && ref.legalBalls > 0 && ref.legalBalls % 6 === 0
        ? 6
        : ref.legalBalls % 6,
    currentOverRuns: ref.currentOverRuns,
    batterRuns: ref.batterRuns,
    dismissed: ref.dismissed,
  };
}
