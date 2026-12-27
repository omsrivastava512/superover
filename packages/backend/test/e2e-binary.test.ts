import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BallFrame } from '../src/types.js';

interface SpawnedBackend {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly proc: ChildProcess;
  readonly dataDir: string;
}

const spawned: SpawnedBackend[] = [];

async function startBackendBinary(): Promise<SpawnedBackend> {
  const dataDir = mkdtempSync(resolve(tmpdir(), 'krikbuzz-e2e-bin-'));
  const entry = resolve(process.cwd(), 'dist/backend/src/server.js');
  const proc = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      DATA_DIR: dataDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = await new Promise<string>((resolveUrl, rejectUrl) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      rejectUrl(new Error(`Backend binary did not start. stdout=${stdout} stderr=${stderr}`));
    }, 8000);

    proc.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
      const match = /Listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(stdout);
      if (match?.[1] !== undefined) {
        clearTimeout(timer);
        resolveUrl(match[1]);
      }
    });
    proc.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      rejectUrl(new Error(`Backend exited early (${code}). stderr=${stderr}`));
    });
  });

  const wsUrl = `${baseUrl.replace('http://', 'ws://')}/ws`;
  const handle: SpawnedBackend = { baseUrl, wsUrl, proc, dataDir };
  spawned.push(handle);
  return handle;
}

afterEach(async () => {
  while (spawned.length > 0) {
    const item = spawned.pop()!;
    item.proc.kill('SIGTERM');
    await new Promise<void>((resolveExit) => {
      if (item.proc.exitCode !== null) {
        resolveExit();
        return;
      }
      const timer = setTimeout(() => {
        item.proc.kill('SIGKILL');
        resolveExit();
      }, 3000);
      item.proc.once('exit', () => {
        clearTimeout(timer);
        resolveExit();
      });
    });
    rmSync(item.dataDir, { recursive: true, force: true });
  }
});

describe('compiled backend binary e2e (D04 2.7s cadence)', () => {
  it('serves health, matches, balls, and live WS balls within the 3s brief cap', async () => {
    const backend = await startBackendBinary();

    const healthRes = await fetch(`${backend.baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.text()).toBe('{"status":"ok"}');

    const matchesRes = await fetch(`${backend.baseUrl}/api/matches`);
    expect(matchesRes.status).toBe(200);
    expect(await matchesRes.text()).toBe('{"matches":[{"id":"demo"}]}');

    const received: BallFrame[] = [];
    const timestamps: number[] = [];
    const ws = new WebSocket(`${backend.wsUrl}?matchId=demo&since=0`);

    await new Promise<void>((resolveDone, rejectDone) => {
      const timer = setTimeout(() => {
        rejectDone(new Error(`Expected 2 live balls in 9s, got ${received.length}`));
      }, 9000);

      ws.addEventListener('message', (event) => {
        const frame = JSON.parse(String(event.data)) as BallFrame;
        received.push(frame);
        timestamps.push(performance.now());
        if (received.length >= 2) {
          clearTimeout(timer);
          resolveDone();
        }
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        rejectDone(err);
      });
    });

    ws.close();

    expect(received.map((f) => f.seq)).toEqual([1, 2]);
    expect(received[0]!.overLabel).toMatch(/^0\.[01]$/);
    const gapMs = timestamps[1]! - timestamps[0]!;
    console.log(`[e2e binary] seq 1->2 measured gap=${gapMs.toFixed(0)}ms (target 2700ms, cap 3000ms)`);
    expect(gapMs).toBeLessThan(3000);

    const ballsRes = await fetch(`${backend.baseUrl}/api/matches/demo/balls?since=0`);
    const body = (await ballsRes.json()) as { balls: BallFrame[] };
    expect(body.balls.slice(0, 2)).toEqual(received);
  }, 15000);
});
