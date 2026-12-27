import type {
  CreditedDelivery,
  MatchConfig,
  MatchState,
  TransitionFacts,
} from '../../cricket-domain/src/index.js';

export type WireDeliveryType = 'legal' | 'wide' | 'no-ball';

/**
 * Exact wire frame shape matching `packages/web/src/types.ts`.
 * Replay and live broadcast emit the exact same pre-formatted frame so a
 * client's `seq <= lastAppliedCursor` dedup (W02) makes the handoff race-free (W03).
 */
export interface BallFrame {
  readonly type: 'ball';
  readonly inningsNumber?: number;
  readonly seq: number;
  readonly deliveryType: WireDeliveryType;
  readonly runsDelta: number;
  readonly wicketDelta: 0 | 1;
  readonly label: string;
  readonly overLabel?: string;
}

/**
 * A committed delivery (D05/DLOG-006).
 * `seq` is the global monotonic sequence across match loops and restarts (D05).
 * `credit` is the canonical domain record for T15 replay verification.
 */
export interface PersistedBall {
  readonly seq: number;
  readonly matchCycle: number;
  readonly credit: CreditedDelivery;
  readonly frame: BallFrame;
  readonly committedAtMs: number;
}

/**
 * Persisted state of one demo match cycle (S01/T04/T05).
 * Initial config (including toss) is persisted once and never redrawn on restart.
 */
export interface MatchCycleRecord {
  readonly matchCycle: number;
  readonly config: MatchConfig;
  readonly state: MatchState;
  readonly completed: boolean;
}

/**
 * The simulator reads its current cycle from memory. Durable writes and older
 * history reads can require database I/O.
 */
export interface Store {
  syncWriter?(intervalMs: number): Promise<boolean>;
  getWatermark(): number;
  getBallsSince(matchId: string, sinceSeq: number, limit?: number): readonly PersistedBall[] | Promise<readonly PersistedBall[]>;
  getAllBalls(matchId: string): readonly PersistedBall[] | Promise<readonly PersistedBall[]>;
  getBallsForCycle(matchId: string, matchCycle: number): readonly PersistedBall[];
  getLastWindow(matchId: string): readonly PersistedBall[];
  getActiveCycle(matchId: string): MatchCycleRecord | null;
  commitBall(entry: PersistedBall, cycle: MatchCycleRecord, facts: TransitionFacts): void | Promise<void>;
  saveCycle(cycle: MatchCycleRecord): void;
  isAvailable(): boolean;
  close(): void | Promise<void>;
}

export class WriterConflict extends Error {}

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export type HealthStatus =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };
