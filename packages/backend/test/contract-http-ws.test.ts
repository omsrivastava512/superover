import { request as httpRequest } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seededRng } from '../src/domain.js';
import { createBackendServer, type RunningBackendServer } from '../src/server.js';
import type { BallFrame, Clock, PersistedBall, Store } from '../src/types.js';

const tempDirs: string[] = [];
const runningServers: RunningBackendServer[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-backend-'));
  tempDirs.push(dir);
  return dir;
}

function makeManualClock(startMs = 1_000_000): Clock & { nowMs: number } {
  let nextId = 1;
  const clock = {
    nowMs: startMs,
    now: () => clock.nowMs,
    setTimeout: () => nextId++,
    clearTimeout: () => {},
  };
  return clock;
}

interface CollectedWs {
  readonly rawMessages: string[];
  readonly frames: BallFrame[];
  readonly closePromise: Promise<{ code: number; reason: string }>;
  waitForCount(count: number, timeoutMs?: number): Promise<void>;
  close(): void;
}

function connectNativeWs(url: string): Promise<CollectedWs> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const rawMessages: string[] = [];
    const frames: BallFrame[] = [];
    const waiters: { count: number; done: () => void }[] = [];

    let settledOpen = false;

    const closePromise = new Promise<{ code: number; reason: string }>((resClose) => {
      ws.addEventListener('close', (event) => {
        if (!settledOpen) {
          settledOpen = true;
          resolve(handle);
        }
        resClose({ code: event.code, reason: event.reason });
      });
    });

    const handle: CollectedWs = {
      rawMessages,
      frames,
      closePromise,
      waitForCount(count: number, timeoutMs = 3000) {
        if (frames.length >= count) {
          return Promise.resolve();
        }
        return new Promise((res, rej) => {
          const timer = setTimeout(() => {
            rej(
              new Error(
                `Timed out waiting for ${count} frames (received ${frames.length})`,
              ),
            );
          }, timeoutMs);
          waiters.push({
            count,
            done: () => {
              clearTimeout(timer);
              res();
            },
          });
        });
      },
      close() {
        try {
          ws.close();
        } catch {
          // ignore
        }
      },
    };

    ws.addEventListener('message', (event) => {
      const text = String(event.data);
      rawMessages.push(text);
      const parsed = JSON.parse(text) as BallFrame;
      frames.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (frames.length >= waiters[i]!.count) {
          waiters.splice(i, 1)[0]!.done();
        }
      }
    });

    ws.addEventListener('open', () => {
      if (!settledOpen) {
        settledOpen = true;
        resolve(handle);
      }
    });

    ws.addEventListener('error', (err) => {
      if (!settledOpen) {
        settledOpen = true;
        reject(err);
      }
    });
  });
}

afterEach(async () => {
  while (runningServers.length > 0) {
    await runningServers.pop()!.close();
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('HTTP contract (brief, DLOG-007, DLOG-009, DLOG-010, DLOG-014, I08)', () => {
  it('returns exact health, matches, balls cursor filtering, 404/400 errors, and dev CORS', async () => {
    const clock = makeManualClock();
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(101),
      clock,
      autoSchedule: false,
      tickIntervalMs: 2700,
    });
    runningServers.push(server);

    // Health exact body
    const healthRes = await fetch(`${server.baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5199' },
    });
    expect(healthRes.status).toBe(200);
    expect(await healthRes.text()).toBe('{"status":"ok"}');
    expect(healthRes.headers.get('access-control-allow-origin')).toBe('http://localhost:5199');

    // Non-localhost origin gets no CORS header
    const externalCors = await fetch(`${server.baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(externalCors.headers.get('access-control-allow-origin')).toBeNull();

    // Matches exact body
    const matchesRes = await fetch(`${server.baseUrl}/api/matches`);
    expect(matchesRes.status).toBe(200);
    expect(await matchesRes.text()).toBe('{"matches":[{"id":"demo"}]}');

    // Empty balls at since=0
    const emptyRes = await fetch(`${server.baseUrl}/api/matches/demo/balls?since=0`);
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ balls: [] });

    // Commit 5 balls
    for (let i = 0; i < 5; i++) {
      clock.nowMs += 2700;
      await server.simulator.step();
    }

    // since=0 returns full history ascending
    const allRes = await fetch(`${server.baseUrl}/api/matches/demo/balls?since=0`);
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as { balls: BallFrame[] };
    expect(allBody.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5]);

    // Exclusive cursor: since=3 returns only 4, 5
    const sliceRes = await fetch(`${server.baseUrl}/api/matches/demo/balls?since=3`);
    expect(sliceRes.status).toBe(200);
    const sliceBody = (await sliceRes.json()) as { balls: BallFrame[] };
    expect(sliceBody.balls.map((b) => b.seq)).toEqual([4, 5]);

    // since=head returns empty
    const headRes = await fetch(`${server.baseUrl}/api/matches/demo/balls?since=5`);
    expect(await headRes.json()).toEqual({ balls: [] });

    // Unknown match -> 404 plain error
    const unknownRes = await fetch(`${server.baseUrl}/api/matches/nope/balls?since=0`);
    expect(unknownRes.status).toBe(404);
    expect(await unknownRes.json()).toEqual({ error: 'Match not found' });

    // Invalid since -> 400
    expect((await fetch(`${server.baseUrl}/api/matches/demo/balls?since=-1`)).status).toBe(400);
    expect((await fetch(`${server.baseUrl}/api/matches/demo/balls?since=abc`)).status).toBe(400);

    // POST /api/matches/demo/simulate intentionally not implemented (DLOG-009)
    expect(
      (await fetch(`${server.baseUrl}/api/matches/demo/simulate`, { method: 'POST' })).status,
    ).toBe(404);

    // Malformed request URL returns 400 cleanly instead of crashing the server
    const malformedStatus = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        {
          host: server.host,
          port: server.port,
          path: 'http://[invalid',
          method: 'GET',
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        },
      );
      req.on('error', reject);
      req.end();
    });
    expect(malformedStatus).toBe(400);
    expect((await fetch(`${server.baseUrl}/api/health`)).status).toBe(200);
  });

  it('returns only the active cycle without changing full history or replay across rollover', async () => {
    const clock = makeManualClock();
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(101),
      clock,
      autoSchedule: false,
      tickIntervalMs: 2700,
    });
    runningServers.push(server);
    const url = `${server.baseUrl}/api/matches/demo/balls`;
    const read = async (query = ''): Promise<BallFrame[]> => {
      const response = await fetch(url + query);
      expect(response.status).toBe(200);
      return ((await response.json()) as { balls: BallFrame[] }).balls;
    };
    const step = async () => {
      clock.nowMs += 2700;
      await server.simulator.step();
    };

    expect(await read('?cycle=current')).toEqual([]);
    for (let i = 0; i < 200 && !server.store.getActiveCycle('demo')?.completed; i++) {
      await step();
    }
    const terminal = server.store.getActiveCycle('demo')!;
    expect(terminal.completed).toBe(true);
    const terminalBalls = await read('?cycle=current');
    const lastSeq = terminalBalls.at(-1)!.seq;
    expect(terminalBalls).toEqual(await read('?since=0'));

    // A delivery can commit between the bootstrap HTTP response and socket open.
    await step();
    expect(server.store.getActiveCycle('demo')!.matchCycle).toBe(terminal.matchCycle + 1);
    const readHistorySpy = vi.spyOn(server.store, 'getBallsSince');
    const current = await read('?cycle=current');
    expect(readHistorySpy).not.toHaveBeenCalled();
    readHistorySpy.mockRestore();
    expect(current.map((ball) => ball.seq)).toEqual([lastSeq + 1]);
    expect(current[0]!.inningsNumber).toBe(1);
    expect(await read()).toEqual([...terminalBalls, ...current]);
    expect(await read('?since=0')).toEqual([...terminalBalls, ...current]);
    expect(await read(`?since=${lastSeq}`)).toEqual(current);

    const client = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=${lastSeq}`);
    try {
      await client.waitForCount(1);
      await step();
      await client.waitForCount(2);
      expect(client.frames.map((ball) => ball.seq)).toEqual([lastSeq + 1, lastSeq + 2]);
      expect(client.frames).toEqual(await read('?cycle=current'));
    } finally {
      client.close();
    }

    for (const query of ['?cycle=previous', '?cycle=', '?cycle=current&since=0', '?cycle=current&cycle=current']) {
      expect((await fetch(url + query)).status).toBe(400);
    }
    expect((await fetch(`${server.baseUrl}/api/matches/nope/balls?cycle=current`)).status).toBe(404);
    server.store.setAvailableForTest(false);
    expect((await fetch(url + '?cycle=current')).status).toBe(503);
  });

  it('rejects inconsistent current-cycle cache reads during recovery and accepts a consistent retry', async () => {
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(101),
      clock: makeManualClock(),
      autoSchedule: false,
      tickIntervalMs: 2700,
    });
    runningServers.push(server);
    const url = `${server.baseUrl}/api/matches/demo/balls?cycle=current`;
    const assertUnavailable = async () => {
      const response = await fetch(url);
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'Store unavailable' });
    };

    await server.simulator.step();
    await server.simulator.step();
    const active = server.store.getActiveCycle('demo')!;
    const balls = server.store.getBallsForCycle('demo', active.matchCycle);
    const head = server.store.getWatermark();
    expect(balls).toHaveLength(2);

    // Restore has published the new head but not the matching delivery cache.
    const watermark = vi.spyOn(server.store, 'getWatermark').mockReturnValueOnce(head + 1);
    try {
      await assertUnavailable();
    } finally {
      watermark.mockRestore();
    }

    // Restore has published deliveries for a new cycle but not its state.
    const cycleRead = vi.spyOn(server.store, 'getBallsForCycle');
    try {
      cycleRead.mockReturnValueOnce(balls.map((entry) => ({ ...entry, matchCycle: active.matchCycle + 1 })));
      await assertUnavailable();
      cycleRead.mockReturnValueOnce([]);
      await assertUnavailable();
      cycleRead.mockReturnValueOnce([balls[0]!, { ...balls[1]!, frame: { ...balls[1]!.frame, seq: head + 1 } }]);
      await assertUnavailable();
      cycleRead.mockReturnValueOnce([{ ...balls[0]!, seq: head - 2, frame: { ...balls[0]!.frame, seq: head - 2 } }, balls[1]!]);
      await assertUnavailable();
    } finally {
      cycleRead.mockRestore();
    }

    const activeRead = vi.spyOn(server.store, 'getActiveCycle').mockReturnValueOnce(null);
    try {
      await assertUnavailable();
    } finally {
      activeRead.mockRestore();
    }

    const recovered = await fetch(url);
    expect(recovered.status).toBe(200);
    expect(recovered.headers.get('cache-control')).toBe('no-store');
    expect(await recovered.json()).toEqual({ balls: balls.map((entry) => entry.frame) });
  });

  it('supports bodyless HEAD health checks with GET-equivalent status and route scope', async () => {
    const clock = makeManualClock(10_000);
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(103),
      clock,
      autoSchedule: false,
      tickIntervalMs: 2700,
      stallThresholdTicks: 2,
    });
    runningServers.push(server);

    const assertHealthHead = async (status: number) => {
      const response = await fetch(`${server.baseUrl}/api/health`, { method: 'HEAD' });
      expect(response.status).toBe(status);
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(await response.text()).toBe('');
    };

    await assertHealthHead(200);
    clock.nowMs = 10_000 + 2700 * 3 - 1;
    await assertHealthHead(200);
    clock.nowMs += 1;
    await assertHealthHead(503);

    await server.simulator.step();
    await assertHealthHead(200);

    server.store.setAvailableForTest(false);
    await assertHealthHead(503);

    const unsupported = await fetch(`${server.baseUrl}/api/matches`, { method: 'HEAD' });
    expect(unsupported.status).toBe(404);
    expect(await unsupported.text()).toBe('');
  });

  it('returns 503 on stall (>= 2 consecutive missed ticks) and when store is unavailable (I08, DLOG-014)', async () => {
    const clock = makeManualClock(10_000);
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(102),
      clock,
      autoSchedule: false,
      tickIntervalMs: 2700,
      stallThresholdTicks: 2,
    });
    runningServers.push(server);

    // Just below threshold (8099ms elapsed < 8100ms) -> healthy
    clock.nowMs = 10_000 + 2700 * 3 - 1;
    expect((await fetch(`${server.baseUrl}/api/health`)).status).toBe(200);

    // At threshold (2 consecutive missed ticks = 8100ms) -> 503
    clock.nowMs = 10_000 + 2700 * 3;
    const stalledRes = await fetch(`${server.baseUrl}/api/health`);
    expect(stalledRes.status).toBe(503);
    expect(await stalledRes.json()).toEqual({ status: 'error', error: 'simulator stalled' });

    // Stepping recovers progress timestamp -> 200
    await server.simulator.step();
    expect((await fetch(`${server.baseUrl}/api/health`)).status).toBe(200);

    // Store unavailable -> 503
    server.store.setAvailableForTest(false);
    const storeDownRes = await fetch(`${server.baseUrl}/api/health`);
    expect(storeDownRes.status).toBe(503);
    expect(await storeDownRes.json()).toEqual({ status: 'error', error: 'store unavailable' });
  });
});

describe('WebSocket replay, byte-identity, restart-seed, 2-client convergence, and 50-client fan-out', () => {
  it('holds live deliveries during a delayed history read and publishes only after commit', async () => {
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(61),
      autoSchedule: false,
    });
    runningServers.push(server);
    await server.simulator.step();
    const history = server.store.getBallsSince('demo', 0);
    let markRead!: () => void;
    const read = new Promise<void>((resolve) => { markRead = resolve; });
    let resume!: (balls: readonly PersistedBall[]) => void;
    const delayed = new Promise<readonly PersistedBall[]>((resolve) => { resume = resolve; });
    const store: Store = server.store;
    const getBalls = vi.spyOn(store, 'getBallsSince');
    getBalls.mockImplementationOnce(() => {
      markRead();
      return delayed;
    });
    const client = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=0`);
    await read;
    await server.simulator.step();
    resume(history);
    await client.waitForCount(2);
    expect(client.frames.map((frame) => frame.seq)).toEqual([1, 2]);

    let rejectWrite!: (error: Error) => void;
    const write = new Promise<void>((_, reject) => { rejectWrite = reject; });
    vi.spyOn(store, 'commitBall').mockImplementationOnce(() => write);
    const pending = server.simulator.step();
    await expect(server.simulator.step()).rejects.toThrow('already in progress');
    rejectWrite(new Error('Rolled back'));
    await expect(pending).rejects.toThrow('Rolled back');
    expect(server.store.getWatermark()).toBe(2);
    await server.simulator.step();
    await client.waitForCount(3);
    expect(client.frames.map((frame) => frame.seq)).toEqual([1, 2, 3]);
    client.close();
  });

  it('closes cleanly for unknown matchId or invalid since cursor', async () => {
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(201),
      autoSchedule: false,
    });
    runningServers.push(server);

    const badMatch = await connectNativeWs(`${server.wsUrl}?matchId=unknown&since=0`);
    expect((await badMatch.closePromise).code).toBe(1008);

    const badSince = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=xyz`);
    expect((await badSince.closePromise).code).toBe(1008);
  });

  it('delivers byte-identical replay and live frames in ascending order (W02/W03)', async () => {
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(202),
      autoSchedule: false,
    });
    runningServers.push(server);

    const liveClient = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=0`);
    for (let i = 0; i < 6; i++) {
      await server.simulator.step();
    }
    await liveClient.waitForCount(6);

    const replayClient = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=0`);
    await replayClient.waitForCount(6);

    expect(replayClient.rawMessages).toEqual(liveClient.rawMessages);
    expect(replayClient.frames.map((f) => f.seq)).toEqual([1, 2, 3, 4, 5, 6]);

    // Step 2 more balls and confirm replay client transitions cleanly into live
    await server.simulator.step();
    await server.simulator.step();
    await liveClient.waitForCount(8);
    await replayClient.waitForCount(8);

    expect(replayClient.rawMessages).toEqual(liveClient.rawMessages);
    liveClient.close();
    replayClient.close();
  });

  it('persists watermark and toss across restart and recovers lagging state.json (D05/S01/S08)', async () => {
    const dataDir = makeTempDir();

    const first = await createBackendServer({
      dataDir,
      port: 0,
      rng: seededRng(303),
      autoSchedule: false,
    });
    for (let i = 0; i < 8; i++) {
      await first.simulator.step();
    }
    const tossBefore = {
      tossWinner: first.simulator.getActiveCycle()!.config.tossWinner,
      tossDecision: first.simulator.getActiveCycle()!.config.tossDecision,
    };
    expect(first.store.getWatermark()).toBe(8);
    await first.close();

    // Restart on same dataDir
    const second = await createBackendServer({
      dataDir,
      port: 0,
      rng: seededRng(999),
      autoSchedule: false,
    });
    runningServers.push(second);

    expect(second.store.getWatermark()).toBe(8);
    const tossAfter = {
      tossWinner: second.simulator.getActiveCycle()!.config.tossWinner,
      tossDecision: second.simulator.getActiveCycle()!.config.tossDecision,
    };
    expect(tossAfter).toEqual(tossBefore);

    const nextBall = await second.simulator.step();
    expect(nextBall.seq).toBe(9);

    const res = await fetch(`${second.baseUrl}/api/matches/demo/balls?since=0`);
    const body = (await res.json()) as { balls: BallFrame[] };
    expect(body.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);

    // Simulate state.json lagging behind balls.ndjson (crash between append and rename)
    await second.close();
    runningServers.pop();
    const statePath = join(dataDir, 'state.json');
    const savedState = JSON.parse(readFileSync(statePath, 'utf8')) as { watermark: number };
    writeFileSync(statePath, JSON.stringify({ ...savedState, watermark: 7 }), 'utf8');

    const third = await createBackendServer({
      dataDir,
      port: 0,
      rng: seededRng(777),
      autoSchedule: false,
    });
    runningServers.push(third);
    expect(third.store.getWatermark()).toBe(9);
    expect((await third.simulator.step()).seq).toBe(10);
  });

  it('converges two reconnecting real WS clients with different cursors', async () => {
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(404),
      autoSchedule: false,
    });
    runningServers.push(server);

    const clientA = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=0`);
    const clientB = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=0`);

    for (let i = 0; i < 4; i++) await server.simulator.step();
    await clientA.waitForCount(4);
    await clientB.waitForCount(4);
    clientA.close();
    await clientA.closePromise;

    for (let i = 0; i < 3; i++) await server.simulator.step();
    await clientB.waitForCount(7);
    clientB.close();
    await clientB.closePromise;

    // Advance while both are offline
    for (let i = 0; i < 5; i++) await server.simulator.step();

    const reconnectA = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=4`);
    const reconnectB = await connectNativeWs(`${server.wsUrl}?matchId=demo&since=7`);
    await reconnectA.waitForCount(8); // 5..12
    await reconnectB.waitForCount(5); // 8..12

    for (let i = 0; i < 3; i++) await server.simulator.step(); // 13..15
    await reconnectA.waitForCount(11);
    await reconnectB.waitForCount(8);

    const fullA = [...clientA.frames, ...reconnectA.frames];
    const fullB = [...clientB.frames, ...reconnectB.frames];
    expect(fullA).toEqual(fullB);
    expect(fullA.map((f) => f.seq)).toEqual(
      Array.from({ length: 15 }, (_, idx) => idx + 1),
    );

    reconnectA.close();
    reconnectB.close();
  });

  it('fans out every committed ball to 50 local WS clients in order within 1 second', async () => {
    const server = await createBackendServer({
      dataDir: makeTempDir(),
      port: 0,
      rng: seededRng(505),
      autoSchedule: false,
    });
    runningServers.push(server);

    const clientCount = 50;
    const ballCount = 15;
    const clients = await Promise.all(
      Array.from({ length: clientCount }, () =>
        connectNativeWs(`${server.wsUrl}?matchId=demo&since=0`),
      ),
    );
    expect(server.wsHub.getClientCount()).toBe(clientCount);

    let worstFanOutMs = 0;
    const expectedRaw: string[] = [];

    for (let b = 1; b <= ballCount; b++) {
      const t0 = performance.now();
      const entry = await server.simulator.step();
      expectedRaw.push(JSON.stringify(entry.frame));
      await Promise.all(clients.map((c) => c.waitForCount(b, 1000)));
      const elapsed = performance.now() - t0;
      if (elapsed > worstFanOutMs) {
        worstFanOutMs = elapsed;
      }
      expect(elapsed).toBeLessThan(1000);
    }

    for (const client of clients) {
      expect(client.rawMessages).toEqual(expectedRaw);
      client.close();
    }

    // Local timing convention (superover#3 §7): measure generation-to-client-receipt
    // (from right before `simulator.step()`, which generates, scores, commits to disk,
    // verifies T15 checkpoints, and broadcasts, through receipt at all 50 sockets).
    // This is this test's chosen convention, not an organizer-defined metric.
    console.log(
      `[50-client local fan-out] ${clientCount} clients x ${ballCount} balls, worst generation-to-client-receipt=${worstFanOutMs.toFixed(1)}ms (test convention; local only, not deployed load)`,
    );
  });
});
