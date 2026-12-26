/**
 * Krikbuzz Live — isolated cricket domain: shared domain contract.
 *
 * This module is the single source of truth for the domain's data shapes and
 * public interfaces. It is intentionally dependency-free: no scoring, no
 * sampling, no RNG implementation lives here. The concrete behaviors are
 * implemented in `state`, `scorer`, `generator`, and `replay`, all of which
 * consume these types.
 *
 * Authority: decisions D01–D03, S01–S13, T15, T16 in the approved decision
 * registry, and the K01–K35 cricket edge-case matrix in that registry. The
 * isolated domain implements the Option A
 * supported-outcome baseline (S02) only; byes, leg-byes, complex extras,
 * run-outs, stumpings and other dismissal types are valid cricket but are
 * deliberately unsupported (see `outcomes`).
 */

/* ------------------------------------------------------------------ *
 * Teams and match configuration
 * ------------------------------------------------------------------ */

/** A single roster. Batting order is fixed (opening pair = indices 0 and 1);
 *  bowling order is the five designated bowlers who rotate by over (S01). */
export interface TeamConfig {
  name: string;
  /** Exactly 11 player ids, batting order. Index 0 is the opening striker. */
  battingOrder: readonly string[];
  /** Exactly 5 designated bowlers, rotation order. */
  bowlingOrder: readonly string[];
}

export interface MatchConfig {
  matchId: string;
  /** `teams[0]` is the "first" listed team, `teams[1]` the "second". */
  teams: readonly [TeamConfig, TeamConfig];
  /** Which team won the coin toss (index into `teams`). Persisted once. */
  tossWinner: 0 | 1;
  /** The toss winner's choice. Persisted once, never redrawn on restart (S01). */
  tossDecision: 'bat' | 'field';
}

/* ------------------------------------------------------------------ *
 * Delivery proposals and canonical credited deliveries
 * ------------------------------------------------------------------ */

export type DismissalType = 'bowled' | 'caught' | 'lbw';

/** A supported delivery outcome the generator may propose (S02, S12).
 *
 * The proposal is *context-independent*: it describes only the adjudicated
 * delivery. Whether runs are actually credited (including terminal-chase
 * truncation) is decided by the scorer, not the generator.
 *
 * - `legal`: an ordinary ball. `runs` is the bat runs (0–3 are running runs,
 *   4/6 are boundaries). `qualifyingBoundary` distinguishes a boundary 4/6
 *   (credited in full at a terminal chase cutoff) from a non-boundary 4/6
 *   (an all-runs score, treated as running runs). For `runs` 0–3 the flag
 *   must be `false`.
 * - `wide`: a simple wide — one extra, no legal ball, no bat runs (CRIC-009).
 * - `noball`: a no-ball — one no-ball penalty plus `batRuns` off the bat
 *   (0–3 running, 4/6 boundary only). Non-boundary no-ball 4s and 6s are
 *   excluded. A dismissal can never accompany a no-ball
 *   (K13, K14, CRIC-020). For `batRuns` 0–3 the flag must be `false`.
 *   For `batRuns` 4 or 6 the flag must be `true`.
 * - `wicket`: a legal wicket, no completed bat runs.
 */
export type DeliveryProposal =
  | { kind: 'legal'; runs: 0 | 1 | 2 | 3 | 4 | 6; qualifyingBoundary: boolean }
  | { kind: 'wide' }
  | { kind: 'noball'; batRuns: 0 | 1 | 2 | 3 | 4 | 6; qualifyingBoundary: boolean }
  | { kind: 'wicket'; dismissal: DismissalType };

export type DeliveryType = 'legal' | 'wide' | 'noball' | 'wicket';
export type Qualifier = 'none' | 'running' | 'boundary';

/**
 * The canonical, authoritative record of a delivery as scored (S12).
 *
 * This is what is persisted and replayed. It is produced by the scorer and is
 * the *only* replay input — replay never re-derives it from a raw proposal and
 * never re-runs the RNG (T15, S06). `teamDelta = batterDelta + extrasDelta`
 * always holds (CRIC-002/004).
 *
 * Attribution (`overIndex`, `striker`, `bowler`) is captured *before* the
 * delivery's effects change participants (S13). `seq` is an optional, opaque
 * durable sequence marker carried for integrity/contiguity checks; the pure
 * domain does not allocate it (durable sequence is a later workstream, T04/T05).
 */
export interface CreditedDelivery {
  seq?: number;
  matchId: string;
  inningsNumber: 1 | 2;
  /** The over (0-based within the innings) this delivery belongs to. */
  overIndex: number;
  striker: string;
  bowler: string;
  deliveryType: DeliveryType;
  /** Legal deliveries advance the legal-ball count; wides/no-balls do not. */
  legalBall: boolean;
  teamDelta: number;
  batterDelta: number;
  extrasDelta: number;
  qualifier: Qualifier;
  dismissal?: DismissalType;
  /**
   * Set only on the terminal delivery of a successful chase: the credit was
   * computed with the winning cutoff applied (S12). Replay integrity checks
   * use this to verify the post-credit total actually reaches the target.
   */
  isChaseEnded?: boolean;
}

/* ------------------------------------------------------------------ *
 * Match state
 * ------------------------------------------------------------------ */

export interface BatterStat {
  runs: number;
  dismissed: boolean;
}

export type InningsCloseReason = 'over_limit' | 'all_out' | 'chase_reached';

/** A preserved, completed-innings snapshot (S09: retain prior-innings facts). */
export interface CompletedInnings {
  inningsNumber: 1 | 2;
  battingTeam: 0 | 1;
  teamRuns: number;
  wickets: number;
  extras: number;
  legalBalls: number;
  reason: InningsCloseReason;
}

export interface InningsState {
  teamRuns: number;
  wickets: number;
  /** Total extra runs (wides + no-ball penalties) in the innings. */
  extras: number;
  /** Integer legal-ball count; display overs = floor(legalBalls/6) + '.' + legalBalls%6 (S04). */
  legalBalls: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  /** Every batter in the batting order, keyed by player id. */
  batterStats: Readonly<Record<string, BatterStat>>;
  /** Index of the next batter (in `battingOrder`) to be introduced on a wicket. */
  nextBatterIndex: number;
  /** 0-based index of the current over within this innings. */
  currentOverIndex: number;
  /** Team runs credited in the current over, including extras. */
  currentOverRuns: number;
  /** Legal balls bowled in the current over (0–6). */
  currentOverLegalBalls: number;
  isChase: boolean;
  /** Set for the chase innings: first-innings total + 1 (S05). */
  target?: number;
}

export interface MatchState {
  config: MatchConfig;
  inningsNumber: 1 | 2;
  /** The batting-team index for the current innings. */
  battingTeam: 0 | 1;
  innings: InningsState;
  /** Completed innings, preserved for the result and replay (S09, S13). */
  completedInnings: readonly CompletedInnings[];
  /** Present once the match is over; no further delivery is accepted (INNI-007). */
  result?: MatchResult;
  /** The last credited delivery applied, for replay/integrity (T04). */
  lastDelivery?: CreditedDelivery;
}

export type MatchResult =
  | { type: 'runs'; winner: 0 | 1; margin: number }
  | { type: 'wickets'; winner: 0 | 1; margin: number }
  | { type: 'tie' };

/* ------------------------------------------------------------------ *
 * Domain facts returned by a transition (S10, S13)
 * ------------------------------------------------------------------ */

/** A settlement-triggering over closure. Exactly one is emitted per started
 *  over, including an early closure and an over with zero legal balls (S13, D09). */
export interface OverClosure {
  overIndex: number;
  kind: 'completed' | 'early_closed';
  /** Actual team runs credited in the over, including extras. */
  actualRuns: number;
  legalBalls: number;
}

export interface InningsClosure {
  inningsNumber: 1 | 2;
  teamRuns: number;
  wickets: number;
  extras: number;
  legalBalls: number;
  reason: InningsCloseReason;
  target?: number;
}

export interface MatchClosure {
  result: MatchResult;
  innings1Runs: number;
  innings2Runs: number;
}

export interface TransitionFacts {
  /** The canonical credited delivery for this transition. */
  delivery: CreditedDelivery;
  /** Set when this delivery closes an over (completed or early-closed). */
  over: OverClosure | null;
  /** Set when this delivery completes an innings. */
  innings: InningsClosure | null;
  /** Set when this delivery completes the match. */
  match: MatchClosure | null;
}

export type RejectionReason =
  | 'unsupported_delivery'
  | 'invalid_delivery'
  | 'match_complete'
  | 'innings_complete'
  | 'malformed_state';

/** The result of applying a proposal/credited delivery to a state (S10).
 *  On failure the original state is returned unchanged and no facts are emitted.
 *
 *  `match_complete` — a result already exists; no delivery is accepted (INNI-007).
 *  `innings_complete` — the current innings has ended (30 legal balls, ten
 *  wickets, or the chase reached its target) and has not yet been advanced;
 *  the caller must move to the next innings via `advanceInnings` before
 *  accepting further deliveries. */
export interface TransitionResult {
  ok: boolean;
  /** The authoritative next state (a new object; the input is never mutated). */
  state: MatchState;
  facts: TransitionFacts | null;
  rejection?: RejectionReason;
}

/** Result of `advanceInnings`: the separate initialization step that starts
 *  innings 2 from a completed innings-1 state (S07 immediate transition,
 *  S13: the terminal snapshot is preserved *before* this happens). */
export interface AdvanceResult {
  ok: boolean;
  /** The authoritative next state; the input is returned unchanged on failure. */
  state: MatchState;
  rejection?: 'match_complete' | 'not_first_innings' | 'innings_not_complete' | 'malformed_state';
}

/* ------------------------------------------------------------------ *
 * Randomness and generation
 * ------------------------------------------------------------------ */

/**
 * Injectable source of uniform [0, 1) draws (S06, V12). Production uses fresh
 * randomness; tests use a seeded source so the same seed + config + draw order
 * yields the same proposal sequence (CRIC-038).
 */
export interface RngSource {
  /** Return one sample in [0, 1). */
  next(): number;
}

/** The 18 mutually-exclusive supported atomic outcomes (S14).
 *  This is the authoritative static sampling vocabulary: the flat
 *  `atomic_joint_probabilities` table. */
export type AtomicOutcome =
  | 'legal_dot'
  | 'legal_single'
  | 'legal_two'
  | 'legal_three'
  | 'legal_four__boundary'
  | 'legal_four__non_boundary'
  | 'legal_six__boundary'
  | 'legal_six__non_boundary'
  | 'legal_wicket__bowled'
  | 'legal_wicket__caught'
  | 'legal_wicket__lbw'
  | 'simple_wide'
  | 'noball__0'
  | 'noball__1'
  | 'noball__2'
  | 'noball__3'
  | 'noball__4__boundary'
  | 'noball__6__boundary';

/** A static weight table over the supported atomic outcomes. Values are
 *  nonnegative and finite, with a finite positive total and positive legal
 *  mass (CRIC-042). Unscaled masses are accepted; sampling normalizes them. */
export type OutcomeWeights = Readonly<Record<AtomicOutcome, number>>;

export interface DeliveryGenerator {
  /** Draw one supported, structurally valid delivery proposal (CRIC-039). */
  propose(): DeliveryProposal;
}

export interface WeightValidationResult {
  ok: boolean;
  reason?: string;
}

/* ------------------------------------------------------------------ *
 * Replay and integrity verification (T15)
 * ------------------------------------------------------------------ */

export interface ReplayOutcome {
  /** The reconstructed authoritative state after applying the whole history. */
  ok: boolean;
  state: MatchState;
  /** The number of credited deliveries applied. */
  applied: number;
  /** Set when the history could not be replayed as authoritative: duplicate,
   *  missing or out-of-order records, attribution/sequence mismatch, or a
   *  scorer rejection (T15, REPL-023). A divergent history is reported,
   *  never passed as a successful match. */
  discrepancy?: string;
}

export interface ReplayVerification {
  verified: boolean;
  /** Set when a field, sequence or ordering check failed. */
  discrepancy?: string;
  /** The authoritative fields that were compared. */
  checksRun: number;
}
