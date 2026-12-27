import {
  WeightedDeliveryGenerator,
  advanceInnings,
  createMatchState,
  scoreDelivery,
  verifyCycleReplay,
  type OutcomeWeights,
  type RngSource,
} from './domain.js';
import { formatBallFrame } from './format.js';
import { createDemoMatchConfig } from './teams.js';
import { WriterConflict } from './types.js';
import type {
  Clock,
  HealthStatus,
  MatchCycleRecord,
  PersistedBall,
  Store,
} from './types.js';

export const DEFAULT_MATCH_ID = 'demo';
/** D04: target 2.7 s per delivery (3 s is the hard cap, not the target). */
export const DEFAULT_TICK_INTERVAL_MS = 2700;
/** DLOG-014: mark unhealthy after 2 consecutive missed ticks (I08). */
export const DEFAULT_STALL_THRESHOLD_TICKS = 2;

export interface MatchSimulatorOptions {
  readonly store: Store;
  readonly weights: OutcomeWeights;
  readonly rng: RngSource;
  readonly clock: Clock;
  readonly matchId?: string | undefined;
  readonly tickIntervalMs?: number | undefined;
  readonly stallThresholdTicks?: number | undefined;
  readonly onBallCommitted?: ((entry: PersistedBall) => void) | undefined;
  readonly onIntegrityFailure?: ((discrepancy: string) => void) | undefined;
}

/**
 * Single-advancer demo match simulator (S07, S08, D04, D05, T15).
 *
 * - Owns one active match cycle at a time for `matchId` (`"demo"`).
 * - Uses injected clock and RNG; no wall-clock/global RNG calls inside logic.
 * - Verifies replay integrity on startup and at deduplicated over/innings/match
 *   checkpoints (T15), using the `toPerMatchSeqCredits` adapter inside `verifyCycleReplay`.
 * - Persists every ball and never deletes history (D05/D05b).
 * - On innings/match completion, preserves the terminal state and transitions
 *   immediately on the next tick with monotonic persistent `seq` (S07/D05).
 */
export class MatchSimulator {
  readonly matchId: string;
  readonly tickIntervalMs: number;
  readonly stallThresholdTicks: number;

  private readonly store: Store;
  private readonly rng: RngSource;
  private readonly clock: Clock;
  private readonly generator: WeightedDeliveryGenerator;
  private readonly onBallCommitted: ((entry: PersistedBall) => void) | undefined;
  private readonly onIntegrityFailure: ((discrepancy: string) => void) | undefined;

  private activeCycle: MatchCycleRecord | null = null;
  private timerHandle: unknown = null;
  private running = false;
  private haltedReason: string | null = null;
  private lastProgressAtMs = 0;
  private inFlight: Promise<unknown> | null = null;

  constructor(options: MatchSimulatorOptions) {
    this.store = options.store;
    this.rng = options.rng;
    this.clock = options.clock;
    this.matchId = options.matchId ?? DEFAULT_MATCH_ID;
    this.tickIntervalMs = options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS;
    this.stallThresholdTicks = options.stallThresholdTicks ?? DEFAULT_STALL_THRESHOLD_TICKS;
    this.onBallCommitted = options.onBallCommitted;
    this.onIntegrityFailure = options.onIntegrityFailure;
    this.generator = new WeightedDeliveryGenerator(this.rng, options.weights);
  }

  /**
   * Initialize or recover the active cycle (S08/T15) and begin scheduling ticks
   * if `autoSchedule` is true (default).
   */
  start(autoSchedule = true): void {
    if (this.running) {
      return;
    }
    this.lastProgressAtMs = this.clock.now();

    const existing = this.store.getActiveCycle(this.matchId);
    if (existing !== null) {
      const cycleBalls = this.store.getBallsForCycle(this.matchId, existing.matchCycle);
      const verification = verifyCycleReplay(existing, cycleBalls);
      if (!verification.verified) {
        const reason = `Restart replay mismatch: ${verification.discrepancy ?? 'unknown'}`;
        this.halt(reason);
        return;
      }
      this.activeCycle = existing;
    } else {
      const config = createDemoMatchConfig(this.matchId, this.rng);
      const initialCycle: MatchCycleRecord = {
        matchCycle: 1,
        config,
        state: createMatchState(config),
        completed: false,
      };
      this.store.saveCycle(initialCycle);
      this.activeCycle = initialCycle;
    }

    this.running = true;
    if (autoSchedule) {
      this.scheduleNextTick();
    }
  }

  stop(): void {
    this.running = false;
    if (this.timerHandle !== null) {
      this.clock.clearTimeout(this.timerHandle);
      this.timerHandle = null;
    }
  }

  private halt(reason: string): void {
    this.haltedReason = reason;
    this.stop();
    this.onIntegrityFailure?.(reason);
  }

  private scheduleNextTick(following = false): void {
    if (!this.running || this.haltedReason !== null) {
      return;
    }
    const elapsed = this.clock.now() - this.lastProgressAtMs;
    this.timerHandle = this.clock.setTimeout(() => {
      this.timerHandle = null;
      if (!this.running || this.haltedReason !== null) {
        return;
      }
      this.inFlight = this.runTick().then((advanced) => {
        this.inFlight = null;
        this.scheduleNextTick(!advanced);
      }).catch((err: unknown) => {
        this.inFlight = null;
        if (err instanceof WriterConflict) {
          this.scheduleNextTick(true);
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        this.halt(`Simulator step error: ${message}`);
      });
    }, following ? 200 : Math.max(0, this.tickIntervalMs - elapsed));
  }

  private async runTick(): Promise<boolean> {
    if (this.store.syncWriter) {
      const previous = this.store.getWatermark();
      const ready = await this.store.syncWriter(this.tickIntervalMs);
      if (!this.running) return false;
      if (this.store.getWatermark() > previous) {
        this.activeCycle = this.store.getActiveCycle(this.matchId);
        const missed = await this.store.getBallsSince(this.matchId, previous);
        for (const ball of missed) this.onBallCommitted?.(ball);
        this.lastProgressAtMs = this.clock.now();
      }
      if (!ready) return false;
    }
    await this.commitNextBall();
    return true;
  }

  /**
   * Advance the demo match by exactly one committed delivery.
   * Immediately transitions past a completed innings or match without pausing
   * delivery cadence (S07). Seq is strictly monotonic across loops (D05).
   */
  async step(): Promise<PersistedBall> {
    if (this.inFlight !== null) throw new Error('A delivery is already in progress');
    const pending = this.commitNextBall();
    this.inFlight = pending;
    try {
      return await pending;
    } finally {
      this.inFlight = null;
    }
  }

  private async commitNextBall(): Promise<PersistedBall> {
    if (this.haltedReason !== null) {
      throw new Error(`Simulator halted: ${this.haltedReason}`);
    }
    if (!this.store.isAvailable()) {
      throw new Error('Store unavailable');
    }

    let cycle = this.activeCycle ?? this.store.getActiveCycle(this.matchId);
    if (cycle === null) {
      const config = createDemoMatchConfig(this.matchId, this.rng);
      cycle = {
        matchCycle: 1,
        config,
        state: createMatchState(config),
        completed: false,
      };
    }

    // Immediate match rollover when previous match finished (S07/D05).
    if (cycle.completed || cycle.state.result !== undefined) {
      const nextCycleConfig = createDemoMatchConfig(this.matchId, this.rng);
      cycle = {
        matchCycle: cycle.matchCycle + 1,
        config: nextCycleConfig,
        state: createMatchState(nextCycleConfig),
        completed: false,
      };
    }

    // Immediate innings rollover after innings 1 finishes (S07/S13).
    if (
      cycle.state.inningsNumber === 1 &&
      cycle.state.completedInnings.length >= 1
    ) {
      const adv = advanceInnings(cycle.state);
      if (!adv.ok) {
        const reason = `Failed to advance innings: ${adv.rejection ?? 'unknown'}`;
        this.halt(reason);
        throw new Error(reason);
      }
      cycle = {
        ...cycle,
        state: adv.state,
      };
    }

    const prevState = cycle.state;
    const proposal = this.generator.propose();
    const transition = scoreDelivery(prevState, proposal);
    if (!transition.ok || transition.facts === null) {
      const reason = `Scorer rejected generated proposal: ${transition.rejection ?? 'unknown'}`;
      this.halt(reason);
      throw new Error(reason);
    }

    const nextSeq = this.store.getWatermark() + 1;
    const credit = transition.facts.delivery;

    // Determine whether this is the first delivery of the over in this innings
    // (DLOG-011: overLabel set only on the first ball of a new over). O(1) using
    // `prevState.lastDelivery` (which `advanceInnings` and new match cycles clear).
    const isFirstBallOfOver =
      prevState.lastDelivery === undefined ||
      prevState.lastDelivery.inningsNumber !== credit.inningsNumber ||
      prevState.lastDelivery.overIndex !== credit.overIndex;

    const frame = formatBallFrame(nextSeq, credit, isFirstBallOfOver);
    const persistedCredit = { ...credit, seq: nextSeq };
    const entry: PersistedBall = {
      seq: nextSeq,
      matchCycle: cycle.matchCycle,
      credit: persistedCredit,
      frame,
      committedAtMs: this.clock.now(),
    };

    const nextCycle: MatchCycleRecord = {
      ...cycle,
      state: transition.state,
      completed: transition.facts.match !== null,
    };

    await this.store.commitBall(entry, nextCycle, transition.facts);
    this.activeCycle = nextCycle;
    this.lastProgressAtMs = entry.committedAtMs;

    // T15 deduplicated checkpoint verification: replay once when over,
    // innings, or match closes (even when multiple closures coincide).
    if (
      transition.facts.over !== null ||
      transition.facts.innings !== null ||
      transition.facts.match !== null
    ) {
      const updatedCycleBalls = this.store.getBallsForCycle(this.matchId, nextCycle.matchCycle);
      const verification = verifyCycleReplay(nextCycle, updatedCycleBalls);
      if (!verification.verified) {
        const reason = `Checkpoint replay mismatch at seq ${nextSeq}: ${verification.discrepancy ?? 'unknown'}`;
        this.halt(reason);
        throw new Error(reason);
      }
    }

    const committed = { ...entry, committedAtMs: this.clock.now() };
    this.onBallCommitted?.(committed);
    return committed;
  }

  async drain(): Promise<void> {
    await this.inFlight;
  }

  getActiveCycle(): MatchCycleRecord | null {
    return this.activeCycle;
  }

  getHaltedReason(): string | null {
    return this.haltedReason;
  }

  /**
   * I08 health evaluation (DLOG-014):
   * - Store unavailable → unhealthy (503)
   * - Simulator halted (e.g. T15 mismatch) → unhealthy (503)
   * - Missed `stallThresholdTicks` consecutive ticks (default 2, i.e. elapsed
   *   >= tickIntervalMs * 3) while running → unhealthy (503)
   */
  getHealthStatus(nowMs = this.clock.now()): HealthStatus {
    if (!this.store.isAvailable()) {
      return { ok: false, reason: 'store unavailable' };
    }
    if (this.haltedReason !== null) {
      return { ok: false, reason: 'simulator halted' };
    }
    if (this.running) {
      const maxElapsedMs = this.tickIntervalMs * (this.stallThresholdTicks + 1);
      if (nowMs - this.lastProgressAtMs >= maxElapsedMs) {
        return { ok: false, reason: 'simulator stalled' };
      }
    }
    return { ok: true };
  }
}
