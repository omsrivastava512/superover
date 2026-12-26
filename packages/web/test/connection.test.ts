import { describe, expect, it } from 'vitest';
import {
  computeBackoffDelayMs,
  createMatchConnection,
  createSeededRng,
} from '../src/connection';
import {
  BALL_13_WIDE,
  BALL_14,
  BALL_15,
  BALL_16,
  SNAPSHOT_SEQ_12,
  createTimelineFixture,
} from '../src/fixtures';
import { formatOvers, formatRunRate } from '../src/reducer';
import type {
  BallFrame,
  Clock,
  MatchSnapshot,
  MatchTransport,
  OnlineEvents,
  SocketConnection,
  SocketHandlers,
} from '../src/types';

interface ScheduledTask {
  readonly id: number;
  readonly runAt: number;
  readonly delayMs: number;
  readonly callback: () => void;
  cancelled: boolean;
}

class FakeClock implements Clock {
  private now = 0;
  private nextId = 1;
  private tasks: ScheduledTask[] = [];
  readonly recordedDelays: number[] = [];

  setTimeout(callback: () => void, delayMs: number): unknown {
    const task: ScheduledTask = {
      id: this.nextId++,
      runAt: this.now + delayMs,
      delayMs,
      callback,
      cancelled: false,
    };
    this.recordedDelays.push(delayMs);
    this.tasks.push(task);
    return task.id;
  }

  clearTimeout(handle: unknown): void {
    for (const task of this.tasks) {
      if (task.id === handle) {
        task.cancelled = true;
      }
    }
  }

  pendingCount(): number {
    return this.tasks.filter((t) => !t.cancelled).length;
  }

  advanceBy(ms: number): void {
    const target = this.now + ms;
    while (true) {
      const next = this.tasks
        .filter((t) => !t.cancelled && t.runAt <= target)
        .sort((a, b) => a.runAt - b.runAt || a.id - b.id)[0];
      if (next === undefined) {
        break;
      }
      next.cancelled = true;
      this.now = next.runAt;
      next.callback();
    }
    this.now = target;
  }
}

class FakeOnlineEvents implements OnlineEvents {
  private listeners = new Set<() => void>();

  subscribe(onOnline: () => void): () => void {
    this.listeners.add(onOnline);
    return () => {
      this.listeners.delete(onOnline);
    };
  }

  triggerOnline(): void {
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  listenerCount(): number {
    return this.listeners.size;
  }
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(err: unknown): void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('seeded RNG and W06 backoff schedule', () => {
  it('produces identical deterministic sequences and retry delays for the same seed', () => {
    const rng1 = createSeededRng(42);
    const rng2 = createSeededRng(42);

    const delays1 = Array.from({ length: 8 }, (_, i) => computeBackoffDelayMs(i, rng1));
    const delays2 = Array.from({ length: 8 }, (_, i) => computeBackoffDelayMs(i, rng2));

    expect(delays1).toEqual(delays2);

    // Verify W06 schedule: ~0.5s, 1s, 2s, 4s, capped strictly <= 5000ms
    const expectedBases = [500, 1000, 2000, 4000, 5000, 5000, 5000, 5000];
    delays1.forEach((delay, idx) => {
      const base = expectedBases[idx]!;
      expect(delay).toBeGreaterThanOrEqual(Math.round(base * 0.85));
      expect(delay).toBeLessThanOrEqual(Math.min(5000, Math.round(base * 1.15)));
      expect(delay).toBeLessThanOrEqual(5000);
    });

    // Even with maximal RNG sample (1), cap never exceeds 5000ms
    expect(computeBackoffDelayMs(4, () => 1)).toBe(5000);
    expect(computeBackoffDelayMs(10, () => 0.9999)).toBe(5000);
  });

  it('continues retrying at the 5000ms cap indefinitely without inventing a recovery failed state', () => {
    const clock = new FakeClock();
    const socketConnects: number[] = [];

    const transport: MatchTransport = {
      fetchSnapshot: () => Promise.resolve(SNAPSHOT_SEQ_12),
      connectSocket({ since }, handlers) {
        socketConnects.push(since);
        // Fail immediately with onClose after open attempt
        queueMicrotask(() => handlers.onClose('still offline'));
        return { close() {} };
      },
    };

    const controller = createMatchConnection({
      transport,
      clock,
      rng: createSeededRng(7),
    });

    controller.start();
    return flushMicrotasks().then(async () => {
      expect(controller.getState().connectionStatus).toBe('reconnecting');

      // Advance across 6 retry cycles (~0.5s, 1s, 2s, 4s, 5s, 5s)
      for (let i = 0; i < 6; i += 1) {
        clock.advanceBy(5500);
        await flushMicrotasks();
        expect(controller.getState().loadStatus).toBe('ready');
        expect(controller.getState().connectionStatus).toBe('reconnecting');
      }

      expect(socketConnects.length).toBe(7);
      expect(clock.recordedDelays.length).toBe(7);
      expect(clock.recordedDelays.every((d) => d <= 5000)).toBe(true);
      expect(clock.recordedDelays[4]).toBeLessThanOrEqual(5000);
      expect(clock.recordedDelays[5]).toBeLessThanOrEqual(5000);
      expect(clock.recordedDelays[6]).toBeLessThanOrEqual(5000);

      controller.dispose();
    });
  });
});

describe('createMatchConnection lifecycle & stale-callback guards', () => {
  it('handles first-load failure -> error and recovers cleanly on retry()', async () => {
    const clock = new FakeClock();
    const fixture = createTimelineFixture();
    fixture.setSnapshotFailure('B', 'Service unavailable');

    const controller = createMatchConnection({
      transport: fixture.clientB,
      clock,
      rng: createSeededRng(101),
    });

    controller.start();
    await flushMicrotasks();

    expect(controller.getState().loadStatus).toBe('error');
    expect(controller.getState().errorMessage).toBe('Service unavailable');
    expect(controller.getState().connectionStatus).toBe('disconnected');
    expect(clock.pendingCount()).toBe(0);

    fixture.setSnapshotFailure('B', null);
    controller.retry();
    await flushMicrotasks();

    expect(controller.getState().loadStatus).toBe('ready');
    expect(controller.getState().connectionStatus).toBe('connected');
    expect(controller.getState().runs).toBe(10);
    expect(controller.getState().lastAppliedCursor).toBe(12);

    // retry() is a no-op when loadStatus !== 'error'
    controller.retry();
    expect(fixture.getRecordedConnections('B')).toHaveLength(1);

    controller.dispose();
  });

  it('does not open a socket when fetchSnapshot resolves with an invalid snapshot', async () => {
    const clock = new FakeClock();
    const fixture = createTimelineFixture();
    fixture.setSnapshot('B', { ...SNAPSHOT_SEQ_12, matchId: '   ' });

    const controller = createMatchConnection({
      transport: fixture.clientB,
      clock,
      rng: createSeededRng(102),
    });

    controller.start();
    await flushMicrotasks();

    expect(controller.getState().loadStatus).toBe('error');
    expect(controller.getState().hasSnapshot).toBe(false);
    expect(fixture.getRecordedConnections('B')).toHaveLength(0);

    controller.dispose();
  });

  it('ignores stale fetchSnapshot resolution and rejection after retry() or dispose()', async () => {
    const clock = new FakeClock();
    const firstFetch = createDeferred<MatchSnapshot>();
    const secondFetch = createDeferred<MatchSnapshot>();
    let fetchCount = 0;
    let socketCalls = 0;

    const transport: MatchTransport = {
      fetchSnapshot() {
        fetchCount += 1;
        return fetchCount === 1 ? firstFetch.promise : secondFetch.promise;
      },
      connectSocket(_params, handlers) {
        socketCalls += 1;
        handlers.onOpen();
        return { close() {} };
      },
    };

    const controller = createMatchConnection({
      transport,
      clock,
      rng: createSeededRng(11),
    });

    // Simulate first fetch failing, then retry() creating a second fetch, then third start()
    controller.start();
    firstFetch.reject(new Error('first failed'));
    await flushMicrotasks();
    expect(controller.getState().loadStatus).toBe('error');

    // Start a retry (fetch #2), then dispose before it resolves
    controller.retry();
    controller.dispose();
    secondFetch.resolve(SNAPSHOT_SEQ_12);
    await flushMicrotasks();

    expect(socketCalls).toBe(0);
    expect(controller.getState().hasSnapshot).toBe(false);
    expect(controller.getState().loadStatus).toBe('loading');

    // Also verify stale fetch #1 superseded by a new start() before #1 settles
    const pendingA = createDeferred<MatchSnapshot>();
    const pendingB = createDeferred<MatchSnapshot>();
    let callIdx = 0;
    let openedSockets = 0;
    const supersededTransport: MatchTransport = {
      fetchSnapshot() {
        callIdx += 1;
        return callIdx === 1 ? pendingA.promise : pendingB.promise;
      },
      connectSocket(_params, handlers) {
        openedSockets += 1;
        handlers.onOpen();
        return { close() {} };
      },
    };

    const c2 = createMatchConnection({
      transport: supersededTransport,
      clock,
      rng: createSeededRng(12),
    });
    c2.start();
    c2.start(); // supersedes fetch #1
    pendingA.reject(new Error('stale rejection'));
    await flushMicrotasks();
    expect(c2.getState().loadStatus).toBe('loading');
    expect(openedSockets).toBe(0);

    pendingB.resolve(SNAPSHOT_SEQ_12);
    await flushMicrotasks();
    expect(c2.getState().loadStatus).toBe('ready');
    expect(openedSockets).toBe(1);

    c2.dispose();
  });

  it('ignores stale socket callbacks and handles onError idempotently without double-scheduling', async () => {
    const clock = new FakeClock();
    const recordedSockets: {
      handlers: SocketHandlers;
      closeCount: number;
    }[] = [];

    const transport: MatchTransport = {
      fetchSnapshot: () => Promise.resolve(SNAPSHOT_SEQ_12),
      connectSocket(_params, handlers): SocketConnection {
        const entry = { handlers, closeCount: 0 };
        recordedSockets.push(entry);
        return {
          close() {
            entry.closeCount += 1;
          },
        };
      },
    };

    const controller = createMatchConnection({
      transport,
      clock,
      rng: createSeededRng(55),
    });

    controller.start();
    await flushMicrotasks();

    expect(recordedSockets).toHaveLength(1);
    const sock1 = recordedSockets[0]!;
    expect(controller.getState().connectionStatus).toBe('connecting');

    // Fire onError followed by paired onClose on sock1 -> must schedule exactly once and close sock1 once
    sock1.handlers.onError?.();
    sock1.handlers.onClose('after error');
    sock1.handlers.onError?.();

    expect(sock1.closeCount).toBe(1);
    expect(controller.getState().connectionStatus).toBe('reconnecting');
    expect(clock.pendingCount()).toBe(1);

    // Trigger backoff timer -> opens sock2
    clock.advanceBy(1000);
    expect(recordedSockets).toHaveLength(2);
    const sock2 = recordedSockets[1]!;

    // Stale callbacks from sock1 must be completely ignored
    sock1.handlers.onOpen();
    sock1.handlers.onBall(BALL_13_WIDE);
    sock1.handlers.onClose();
    sock1.handlers.onError?.();

    expect(controller.getState().connectionStatus).toBe('connecting');
    expect(controller.getState().runs).toBe(10);
    expect(controller.getState().lastAppliedCursor).toBe(12);
    expect(clock.pendingCount()).toBe(0);

    // Now sock2 opens and receives BALL_13_WIDE
    sock2.handlers.onOpen();
    expect(controller.getState().connectionStatus).toBe('connected');
    sock2.handlers.onBall(BALL_13_WIDE);
    expect(controller.getState().runs).toBe(11);
    expect(controller.getState().lastAppliedCursor).toBe(13);

    controller.dispose();
    expect(sock2.closeCount).toBe(1);

    // Post-dispose callbacks on sock2 ignored
    sock2.handlers.onBall(BALL_14);
    expect(controller.getState().runs).toBe(11);
  });

  it('cancels pending backoff timer on browser online event and reconnects from lastAppliedCursor', async () => {
    const clock = new FakeClock();
    const onlineEvents = new FakeOnlineEvents();
    const fixture = createTimelineFixture();

    const controller = createMatchConnection({
      transport: fixture.clientB,
      clock,
      rng: createSeededRng(99),
      onlineEvents,
    });

    controller.start();
    await flushMicrotasks();

    fixture.commitBall(BALL_13_WIDE);
    expect(controller.getState().runs).toBe(11);
    expect(controller.getState().lastAppliedCursor).toBe(13);

    // Disconnect -> pending backoff timer scheduled
    fixture.disconnectClient('B', 'network down');
    expect(controller.getState().connectionStatus).toBe('reconnecting');
    expect(clock.pendingCount()).toBe(1);

    // Commit 14 while offline, then trigger browser online event before backoff fires
    fixture.commitBall(BALL_14);
    onlineEvents.triggerOnline();

    expect(clock.pendingCount()).toBe(0);
    expect(controller.getState().connectionStatus).toBe('connected');
    expect(controller.getState().lastAppliedCursor).toBe(14);
    expect(controller.getState().runs).toBe(13);

    const connections = fixture.getRecordedConnections('B');
    expect(connections).toEqual([
      { matchId: 'demo', since: 12 },
      { matchId: 'demo', since: 13 },
    ]);

    controller.dispose();
    expect(onlineEvents.listenerCount()).toBe(0);
  });
});

describe('two-client deterministic timeline & gap recovery (acceptance item 3)', () => {
  it('converges Client A and Client B through seq 16, gap recovery (15 before 14), and duplicate 14 suppression', async () => {
    const clock = new FakeClock();
    const fixture = createTimelineFixture();

    const clientA = createMatchConnection({
      transport: fixture.clientA,
      clock,
      rng: createSeededRng(1),
    });

    const clientB = createMatchConnection({
      transport: fixture.clientB,
      clock,
      rng: createSeededRng(2),
    });

    // 1. Client A starts and connects live at seq 12
    clientA.start();
    await flushMicrotasks();
    expect(clientA.getState().connectionStatus).toBe('connected');
    expect(clientA.getState().runs).toBe(10);
    expect(formatOvers(clientA.getState().legalBalls)).toBe('1.2');
    expect(formatRunRate(clientA.getState().runs, clientA.getState().legalBalls)).toBe('7.50');

    // 2. Client B loads snapshot at seq 12, but seq 13 (wide) commits before B's socket opens
    fixture.setAutoOpen(false);
    clientB.start();
    await flushMicrotasks();

    expect(clientB.getState().loadStatus).toBe('ready');
    expect(clientB.getState().connectionStatus).toBe('connecting');
    expect(clientB.getState().runs).toBe(10);
    expect(clientB.getState().lastAppliedCursor).toBe(12);

    fixture.commitBall(BALL_13_WIDE);
    expect(clientA.getState().runs).toBe(11);
    expect(clientA.getState().lastAppliedCursor).toBe(13);

    // B's socket opens with since=12 -> receives seq 13 once
    fixture.setAutoOpen(true);
    fixture.openPendingSocket('B');

    expect(clientB.getState().connectionStatus).toBe('connected');
    expect(clientB.getState().runs).toBe(11);
    expect(clientB.getState().wickets).toBe(1);
    expect(clientB.getState().legalBalls).toBe(8);
    expect(clientB.getState().lastAppliedCursor).toBe(13);
    expect(formatOvers(clientB.getState().legalBalls)).toBe('1.2');
    expect(formatRunRate(clientB.getState().runs, clientB.getState().legalBalls)).toBe('8.25');
    expect(clientB.getState().balls.filter((b) => b.seq === 13)).toHaveLength(1);
    expect(clientB.getState().balls[clientB.getState().balls.length - 1]?.label).toBe('Wide');

    // 3. B disconnects after seq 13 -> holds 11/1 with Reconnecting
    fixture.disconnectClient('B', 'transient drop');
    expect(clientB.getState().connectionStatus).toBe('reconnecting');
    expect(clientB.getState().runs).toBe(11);
    expect(clientB.getState().wickets).toBe(1);
    expect(clientB.getState().lastAppliedCursor).toBe(13);

    // 4. 14, 15, 16 commit while B is recovering (A stays live)
    fixture.commitBall(BALL_14);
    fixture.commitBall(BALL_15);
    fixture.commitBall(BALL_16);

    expect(clientA.getState().runs).toBe(18);
    expect(clientA.getState().wickets).toBe(1);
    expect(clientA.getState().legalBalls).toBe(11);
    expect(clientA.getState().lastAppliedCursor).toBe(16);
    expect(formatOvers(clientA.getState().legalBalls)).toBe('1.5');
    expect(formatRunRate(clientA.getState().runs, clientA.getState().legalBalls)).toBe('9.82');

    // 5. Simulate out-of-order replay on B's reconnect (15 delivered before 14, then 14, then 16)
    fixture.setAutoReplayOnConnect(false);
    clock.advanceBy(1000);
    expect(clientB.getState().connectionStatus).toBe('connected');

    fixture.injectFrame('B', BALL_15);
    expect(clientB.getState().lastAppliedCursor).toBe(13);
    expect(clientB.getState().runs).toBe(11);
    expect(clientB.getState().pendingFrames[15]).toEqual(BALL_15);

    fixture.injectFrame('B', BALL_14);
    expect(clientB.getState().lastAppliedCursor).toBe(15);
    expect(clientB.getState().runs).toBe(17);
    expect(clientB.getState().pendingFrames).toEqual({});

    fixture.injectFrame('B', BALL_16);

    // Client A and Client B converge to identical state
    expect(clientB.getState().connectionStatus).toBe('connected');
    expect(clientB.getState().runs).toBe(clientA.getState().runs);
    expect(clientB.getState().wickets).toBe(clientA.getState().wickets);
    expect(clientB.getState().legalBalls).toBe(clientA.getState().legalBalls);
    expect(clientB.getState().lastAppliedCursor).toBe(16);
    expect(formatOvers(clientB.getState().legalBalls)).toBe('1.5');
    expect(formatRunRate(clientB.getState().runs, clientB.getState().legalBalls)).toBe('9.82');
    expect(clientB.getState().balls).toEqual(clientA.getState().balls);

    expect(fixture.getRecordedConnections('B')).toEqual([
      { matchId: 'demo', since: 12 },
      { matchId: 'demo', since: 13 },
    ]);

    // 6. Duplicate seq 14 injected -> ignored (no extra row, no score change)
    const rowCountBeforeDup = clientB.getState().balls.length;
    const runsBeforeDup = clientB.getState().runs;
    const dupFrame: BallFrame = { ...BALL_14, runsDelta: 6 };
    fixture.injectFrame('B', dupFrame);

    expect(clientB.getState().balls).toHaveLength(rowCountBeforeDup);
    expect(clientB.getState().runs).toBe(runsBeforeDup);
    expect(clientB.getState().lastAppliedCursor).toBe(16);

    // 7. Dispose cleans up timers and sockets
    clientA.dispose();
    clientB.dispose();
    expect(fixture.isSocketOpen('A')).toBe(false);
    expect(fixture.isSocketOpen('B')).toBe(false);
    expect(clock.pendingCount()).toBe(0);
  });

  it('automatically replays 14, 15, 16 in order on B reconnect (since=13) to converge with A', async () => {
    const clock = new FakeClock();
    const fixture = createTimelineFixture();

    const clientA = createMatchConnection({
      transport: fixture.clientA,
      clock,
      rng: createSeededRng(3),
    });
    const clientB = createMatchConnection({
      transport: fixture.clientB,
      clock,
      rng: createSeededRng(4),
    });

    clientA.start();
    clientB.start();
    await flushMicrotasks();

    fixture.commitBall(BALL_13_WIDE);
    fixture.disconnectClient('B', 'drop');
    expect(clientB.getState().connectionStatus).toBe('reconnecting');

    fixture.commitBall(BALL_14);
    fixture.commitBall(BALL_15);
    fixture.commitBall(BALL_16);

    // Advance past first backoff delay -> autoReplayOnConnect replays 14, 15, 16 in order
    clock.advanceBy(1000);
    expect(clientB.getState().connectionStatus).toBe('connected');
    expect(clientB.getState().lastAppliedCursor).toBe(16);
    expect(clientB.getState().runs).toBe(clientA.getState().runs);
    expect(clientB.getState().wickets).toBe(clientA.getState().wickets);
    expect(clientB.getState().legalBalls).toBe(clientA.getState().legalBalls);
    expect(clientB.getState().balls).toEqual(clientA.getState().balls);
    expect(fixture.getRecordedConnections('B')).toEqual([
      { matchId: 'demo', since: 12 },
      { matchId: 'demo', since: 13 },
    ]);

    clientA.dispose();
    clientB.dispose();
  });
});
