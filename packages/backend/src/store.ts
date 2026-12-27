import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';
import { replayCycle } from './domain.js';
import type { MatchCycleRecord, PersistedBall, Store } from './types.js';

const LAST_WINDOW_SIZE = 20;

interface PersistedStateFile {
  readonly watermark: number;
  readonly activeCycles: Record<string, MatchCycleRecord>;
  readonly lastWindows: Record<string, PersistedBall[]>;
}

/**
 * Single-instance JSON-file store (DLOG-006):
 * - `balls.ndjson`: append-only ball log (never deletes anything — D05b open)
 * - `state.json`: atomic snapshot holding seq watermark, active cycle state,
 *   and compact last-20 window for fast replay tail reads.
 *
 * Swappable behind the `Store` interface once T02/T03 select a production DB.
 */
export class JsonFileStore implements Store {
  private readonly logPath: string;
  private readonly statePath: string;
  private readonly stateTmpPath: string;

  private logFd: number | null = null;
  private watermark = 0;
  private readonly allBalls = new Map<string, PersistedBall[]>();
  private readonly lastWindows = new Map<string, PersistedBall[]>();
  private readonly activeCycles = new Map<string, MatchCycleRecord>();
  private available = true;
  private closed = false;

  constructor(private readonly dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.logPath = join(dataDir, 'balls.ndjson');
    this.statePath = join(dataDir, 'state.json');
    this.stateTmpPath = join(dataDir, 'state.json.tmp');

    this.loadFromDisk();
    this.logFd = openSync(this.logPath, 'a');
  }

  private loadFromDisk(): void {
    // 1. Load state snapshot if present.
    let savedState: PersistedStateFile | null = null;
    if (existsSync(this.statePath)) {
      const rawState = readFileSync(this.statePath, 'utf8');
      savedState = JSON.parse(rawState) as PersistedStateFile;
      if (typeof savedState.watermark !== 'number' || !Number.isInteger(savedState.watermark) || savedState.watermark < 0) {
        throw new Error(`Invalid watermark in ${this.statePath}`);
      }
      this.watermark = savedState.watermark;
      for (const [matchId, cycle] of Object.entries(savedState.activeCycles ?? {})) {
        this.activeCycles.set(matchId, cycle);
      }
      for (const [matchId, windowBalls] of Object.entries(savedState.lastWindows ?? {})) {
        this.lastWindows.set(matchId, [...windowBalls]);
      }
    }

    // 2. Load append-only ball log (full history preserved for replay).
    if (existsSync(this.logPath)) {
      const rawLog = readFileSync(this.logPath, 'utf8');
      const lines = rawLog.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!.trim();
        if (line.length === 0) {
          continue;
        }
        const entry = JSON.parse(line) as PersistedBall;
        if (!Number.isInteger(entry.seq) || entry.seq < 1) {
          throw new Error(`Corrupt ball log entry at line ${i + 1}: invalid seq`);
        }
        const matchId = entry.credit.matchId;
        let bucket = this.allBalls.get(matchId);
        if (bucket === undefined) {
          bucket = [];
          this.allBalls.set(matchId, bucket);
        }
        bucket.push(entry);
        if (entry.seq > this.watermark) {
          this.watermark = entry.seq;
        }
      }
    }

    // 3. Reconcile last-20 window and recover active cycle if the log is ahead
    //    of state.json (e.g. crash between append and atomic state rename).
    for (const [matchId, balls] of this.allBalls.entries()) {
      balls.sort((a, b) => a.seq - b.seq);
      this.lastWindows.set(matchId, balls.slice(-LAST_WINDOW_SIZE));

      const cycle = this.activeCycles.get(matchId);
      if (cycle !== undefined && balls.length > 0) {
        const cycleBalls = balls.filter((b) => b.matchCycle === cycle.matchCycle);
        const lastSavedSeq = savedState?.watermark ?? 0;
        const lastCycleSeq = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1]!.seq : 0;
        if (lastCycleSeq > lastSavedSeq) {
          const outcome = replayCycle(cycle, cycleBalls);
          if (outcome.ok) {
            this.activeCycles.set(matchId, {
              ...cycle,
              state: outcome.state,
              completed: outcome.state.result !== undefined,
            });
          } else {
            throw new Error(
              `Crash recovery replay failed for match "${matchId}" cycle ${cycle.matchCycle}: ${outcome.discrepancy}`,
            );
          }
        }
      }
    }
  }

  private persistStateSnapshot(
    nextWatermark: number,
    nextActiveCycles: Map<string, MatchCycleRecord>,
    nextLastWindows: Map<string, PersistedBall[]>,
  ): void {
    const payload: PersistedStateFile = {
      watermark: nextWatermark,
      activeCycles: Object.fromEntries(nextActiveCycles.entries()),
      lastWindows: Object.fromEntries(nextLastWindows.entries()),
    };
    const serialized = JSON.stringify(payload);
    const fd = openSync(this.stateTmpPath, 'w');
    try {
      writeSync(fd, serialized, null, 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(this.stateTmpPath, this.statePath);
  }

  getWatermark(): number {
    return this.watermark;
  }

  getBallsSince(matchId: string, sinceSeq: number, limit = Infinity): readonly PersistedBall[] {
    if (sinceSeq >= this.watermark) {
      return [];
    }
    const windowBalls = this.lastWindows.get(matchId);
    if (
      windowBalls !== undefined &&
      windowBalls.length > 0 &&
      sinceSeq >= windowBalls[0]!.seq - 1
    ) {
      return windowBalls.filter((b) => b.seq > sinceSeq).slice(0, limit);
    }
    const balls = this.allBalls.get(matchId);
    if (balls === undefined || balls.length === 0) {
      return [];
    }
    // Binary search for the first element with seq > sinceSeq.
    let lo = 0;
    let hi = balls.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (balls[mid]!.seq <= sinceSeq) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return balls.slice(lo, lo + limit);
  }

  getAllBalls(matchId: string): readonly PersistedBall[] {
    const balls = this.allBalls.get(matchId);
    return balls === undefined ? [] : [...balls];
  }

  getBallsForCycle(matchId: string, matchCycle: number): readonly PersistedBall[] {
    const balls = this.allBalls.get(matchId);
    if (balls === undefined) {
      return [];
    }
    return balls.filter((b) => b.matchCycle === matchCycle);
  }

  getLastWindow(matchId: string): readonly PersistedBall[] {
    const windowBalls = this.lastWindows.get(matchId);
    return windowBalls === undefined ? [] : [...windowBalls];
  }

  getActiveCycle(matchId: string): MatchCycleRecord | null {
    return this.activeCycles.get(matchId) ?? null;
  }

  commitBall(entry: PersistedBall, cycle: MatchCycleRecord): void {
    if (this.closed || this.logFd === null) {
      this.available = false;
      throw new Error('Store is closed');
    }
    if (!Number.isInteger(entry.seq) || entry.seq !== this.watermark + 1) {
      throw new RangeError(
        `Non-monotonic seq commit: got ${entry.seq}, expected ${this.watermark + 1}`,
      );
    }
    const matchId = entry.credit.matchId;

    const existingAll = this.allBalls.get(matchId) ?? [];
    const nextWindow = [...existingAll.slice(-(LAST_WINDOW_SIZE - 1)), entry];
    const nextActiveCycles = new Map(this.activeCycles);
    nextActiveCycles.set(matchId, cycle);
    const nextLastWindows = new Map(this.lastWindows);
    nextLastWindows.set(matchId, nextWindow);

    try {
      writeSync(this.logFd, `${JSON.stringify(entry)}\n`, null, 'utf8');
      fsyncSync(this.logFd);
      this.persistStateSnapshot(entry.seq, nextActiveCycles, nextLastWindows);
    } catch (err) {
      this.available = false;
      throw err;
    }

    // Update in-memory state only after durable writes succeed (T05 atomicity).
    if (!this.allBalls.has(matchId)) {
      this.allBalls.set(matchId, []);
    }
    this.allBalls.get(matchId)!.push(entry);
    this.lastWindows.set(matchId, nextWindow);
    this.activeCycles.set(matchId, cycle);
    this.watermark = entry.seq;
    this.available = true;
  }

  saveCycle(cycle: MatchCycleRecord): void {
    if (this.closed) {
      this.available = false;
      throw new Error('Store is closed');
    }
    const matchId = cycle.config.matchId;
    const nextActiveCycles = new Map(this.activeCycles);
    nextActiveCycles.set(matchId, cycle);
    const nextLastWindows = new Map(this.lastWindows);

    try {
      this.persistStateSnapshot(this.watermark, nextActiveCycles, nextLastWindows);
    } catch (err) {
      this.available = false;
      throw err;
    }

    this.activeCycles.set(matchId, cycle);
    this.available = true;
  }

  isAvailable(): boolean {
    return this.available && !this.closed;
  }

  /** Test hook helper to simulate an unavailable store for I08 health checks. */
  setAvailableForTest(available: boolean): void {
    this.available = available;
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.available = false;
    if (this.logFd !== null) {
      closeSync(this.logFd);
      this.logFd = null;
    }
  }
}

export function ensureDataDir(dataDir: string): void {
  mkdirSync(dataDir, { recursive: true });
}

/** Pin the head once so a long replay can finish even while new balls arrive. */
export async function* readHistory(store: Store, matchId: string, since: number) {
  if (!store.isAvailable()) throw new Error('Store unavailable');
  const head = store.getWatermark();
  while (since < head) {
    const batch = await store.getBallsSince(matchId, since, Math.min(512, head - since));
    if (batch.length === 0) throw new Error('Missing committed deliveries');
    for (const entry of batch) {
      if (entry.seq !== since + 1) throw new Error('Delivery sequence gap');
      since = entry.seq;
    }
    yield batch;
  }
}
