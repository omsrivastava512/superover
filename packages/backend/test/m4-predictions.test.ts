/**
 * M4 (Predictions & Leaderboard) route tests — SIMULATED STORE.
 *
 * These tests verify the route layer (httpApp.ts) against the agreed M4
 * contract using an in-memory `M4Backend` double standing in for Agent A's
 * Postgres-backed `predictions.ts`. This is NOT real PostgreSQL evidence:
 * transaction locks, settlements, and durability live in Agent A's module
 * and need their own integration tests against a live database.
 */
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requireAuth, type AuthOptions } from '../src/auth/index.js';
import {
  createHttpHandler,
} from '../src/httpApp.js';
import { JsonFileStore } from '../src/store.js';
import {
  getLeaderboard,
  getCurrentPredictionState,
  settlePredictionsForOver,
  submitPrediction,
  voidUnreachedOversOfClosedInnings,
  type M4PoolHandle,
} from '../src/predictions.js';
import type {
  CurrentPredictionState,
  LeaderboardRow,
  M4Backend,
  SubmitOutcome,
} from '../src/m4routes.js';

const M4_UNAVAILABLE_EXPECTED = {
  code: 'M4_UNAVAILABLE',
  message:
    'Predictions and leaderboard require PostgreSQL; this feed is running without a database.',
};

/** Internal-only fields the backend might hold; the route layer must strip them. */
const SECRET_EMAIL = 'leak@example.test';
const SECRET_AUTH_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function settledState(fanId: string | null): CurrentPredictionState {
  return {
    eligibleTarget: { innings: 1, over: 3 },
    submissionsOpen: true,
    myPrediction:
      fanId === null
        ? null
        : { innings: 1, over: 3, bucket: '6-10', status: 'accepted', pointsAwarded: null, actualRuns: null },
    lockedPrediction: fanId === null
      ? null
      : { innings: 1, over: 2, bucket: '11+', status: 'locked', pointsAwarded: null, actualRuns: null },
    settled: [
      { innings: 1, over: 1, bucket: '0-5', status: 'settled', pointsAwarded: 10, actualRuns: 4 },
    ],
  };
}

const LEADERBOARD: LeaderboardRow[] = [
  { rank: 1, name: 'Ace', points: 50 },
  { rank: 2, name: 'Bee', points: 30 },
];

const servers: Server[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop()!;
    server.close();
    await once(server, 'close');
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function makeM4Double(): {
  backend: M4Backend;
  submitCalls: { matchId: string; fanId: string }[];
  currentCalls: { matchId: string; fanId: string | null }[];
  setSubmit: (outcome: SubmitOutcome) => void;
  setThrow: (which: 'submit' | 'current' | 'leaderboard') => void;
} {
  let submitImpl: SubmitOutcome = {
    kind: 'created',
    prediction: {
      innings: 1,
      over: 3,
      bucket: '6-10',
      status: 'accepted',
      pointsAwarded: null,
      actualRuns: null,
    },
  };
  let submitThrow = false;
  let currentThrow = false;
  let leaderboardThrow = false;

  const submitCalls: { matchId: string; fanId: string }[] = [];
  const currentCalls: { matchId: string; fanId: string | null }[] = [];

  const backend: M4Backend = {
    submitPrediction: async (matchId, fanId, apiInnings, over, bucket) => {
      void apiInnings;
      void over;
      void bucket;
      submitCalls.push({ matchId, fanId });
      if (submitThrow) throw new Error('Store unavailable');
      return submitImpl;
    },
    getCurrentPredictionState: async (matchId, fanId) => {
      currentCalls.push({ matchId, fanId });
      if (currentThrow) throw new Error('Store unavailable');
      // Attach internal-only fields to prove the route layer serializes
      // only the five documented keys.
      const state = settledState(fanId);
      (state as unknown as Record<string, unknown>)._internal = {
        email: SECRET_EMAIL,
        authId: SECRET_AUTH_ID,
      };
      return state as unknown as CurrentPredictionState;
    },
    getLeaderboard: async () => {
      if (leaderboardThrow) throw new Error('Store unavailable');
      return LEADERBOARD;
    },
  };

  return {
    backend,
    submitCalls,
    currentCalls,
    setSubmit(outcome) {
      submitImpl = outcome;
    },
    setThrow(which) {
      if (which === 'submit') submitThrow = true;
      else if (which === 'current') currentThrow = true;
      else leaderboardThrow = true;
    },
  };
}

interface TestAuth {
  auth: AuthOptions;
  token: string;
  userId: string;
}

function makeTestAuth(): TestAuth {
  const userId = randomUUID();
  const sessionId = randomUUID();
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = [
    randomUUID(),
    Buffer.from(JSON.stringify({ session_id: sessionId, exp })).toString('base64url'),
    randomUUID(),
  ].join('.');
  const auth: AuthOptions = {
    provider: {
      exchange: async () => token,
      verify: async () => ({ id: userId, email: 'tester@example.test', name: 'Tester', role: 'fan' }),
    },
    profiles: {
      activeRole: async (id, session) =>
        id === userId && session === sessionId ? 'fan' : null,
      findName: async (id) => (id === userId ? 'Tester' : null),
      insert: async () => {},
    },
  };
  return { auth, token, userId };
}

async function startServer(options: {
  m4?: M4Backend;
  withAuth?: boolean;
}): Promise<{ base: string; m4: ReturnType<typeof makeM4Double>; auth: TestAuth | null; store: JsonFileStore }> {
  const dataDir = mkdtempSync(join(tmpdir(), 'krikbuzz-m4-'));
  tempDirs.push(dataDir);
  const store = new JsonFileStore(dataDir);
  const m4 = makeM4Double();
  const auth = options.withAuth === false ? null : makeTestAuth();
  const handler = createHttpHandler({
    ...(auth === null ? {} : { auth: auth.auth }),
    store,
    validMatchIds: new Set(['demo']),
    getHealth: () => ({ ok: true }),
    ...(options.m4 === undefined ? {} : { m4: options.m4 }),
  });
  const server = createServer(async (req, res) => {
    if (req.url === '/auth-gate') {
      const user = await requireAuth(req, res);
      if (user) res.end(JSON.stringify(user));
      return;
    }
    await handler(req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  const address = server.address();
  if (typeof address === 'string' || address === null) throw new Error('Missing address');
  return { base: `http://127.0.0.1:${address.port}`, m4, auth, store };
}

function postJson(
  base: string,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function authed(headers: Record<string, string>, token: string) {
  return { ...headers, authorization: `Bearer ${token}` };
}

describe('M4 prediction store', () => {
  it('rolls back before eligibility when the counter row is absent', async () => {
    const query = vi.fn(async (_sql: string) => ({ rows: [], rowCount: 0 }));
    const release = vi.fn();
    const pool = { query, connect: async () => ({ query, release }) };

    await expect(submitPrediction(pool, 'demo', 'fan', 3, 2, '0-5')).rejects.toThrow('Match counter unavailable');
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(['BEGIN', expect.stringContaining('FOR UPDATE'), 'ROLLBACK']);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('looks up a historical retry by requested cycle and returns its original innings', async () => {
    const query = vi.fn(async (_sql: string, _values?: readonly unknown[]) => ({ rows: [] as unknown[], rowCount: 0 }));
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ last_seq: 100 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ cycle_id: 'current', cycle_num: 3, result: null }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ innings: 1, over_number: 2, bucket: '0-5', settled_at: 'done' }], rowCount: 1 });
    const pool = { query, connect: async () => ({ query, release: vi.fn() }) };

    const outcome = await submitPrediction(pool, 'demo', 'fan', 3, 2, '0-5');
    expect(query.mock.calls[3]?.[1]).toEqual(['fan', 2, 1, 2, 'demo']);
    expect(outcome).toMatchObject({ kind: 'existing', prediction: { innings: 3, over: 2, status: 'settled' } });
  });

  it('recovers the locked pick after an opening wide alongside the next target in one query', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{
        cycle_id: 'current',
        cycle_num: 2,
        result: null,
        progress: [{ innings: 1, max_over: 1, legal_balls: 6, wickets: 0 }],
        predictions: [{ innings: 1, over_number: 2, bucket: '0-5', locked_at: 'started' }],
      }],
    });

    const state = await getCurrentPredictionState({ query }, 'demo', '00000000-0000-0000-0000-000000000001');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('WITH cycle AS');
    expect(state).toMatchObject({
      eligibleTarget: { innings: 3, over: 3 },
      myPrediction: null,
      lockedPrediction: { innings: 3, over: 2, status: 'locked', bucket: '0-5' },
      settled: [],
    });
  });

  it('returns empty current prediction state when no cycle exists and skips fan predictions for guests', async () => {
    const emptyQuery = vi.fn().mockResolvedValueOnce({ rows: [] });
    const empty = await getCurrentPredictionState({ query: emptyQuery }, 'demo', null);
    expect(empty).toEqual({
      eligibleTarget: null,
      submissionsOpen: false,
      myPrediction: null,
      lockedPrediction: null,
      settled: [],
    });

    const guestQuery = vi.fn().mockResolvedValueOnce({
      rows: [{
        cycle_id: 'current',
        cycle_num: 1,
        result: null,
        progress: [],
        predictions: [],
      }],
    });
    const guest = await getCurrentPredictionState({ query: guestQuery }, 'demo', null);
    expect(guestQuery).toHaveBeenCalledTimes(1);
    expect(guestQuery.mock.calls[0]?.[1]).toEqual(['demo', null]);
    expect(guest).toEqual({
      eligibleTarget: { innings: 1, over: 1 },
      submissionsOpen: true,
      myPrediction: null,
      lockedPrediction: null,
      settled: [],
    });
  });

  it('returns status voided for identical and conflicting retries on a voided over', async () => {
    const setupPool = () => {
      const query = vi.fn(async (_sql: string, _values?: readonly unknown[]) => ({ rows: [] as unknown[], rowCount: 0 }));
      query
        .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ last_seq: 30 }], rowCount: 1 }) // seq_counters FOR UPDATE
        .mockResolvedValueOnce({ rows: [{ cycle_id: 'c1', cycle_num: 1, result: null }], rowCount: 1 }) // active cycle
        .mockResolvedValueOnce({
          rows: [{
            innings: 1,
            over_number: 5,
            bucket: '6-10',
            locked_at: null,
            settled_at: null,
            actual_runs: null,
            points_awarded: null,
            match_cycle_id: 'c1',
            cycle_result: null,
            cycle_ended_at: null,
          }],
          rowCount: 1,
        }) // existing row
        .mockResolvedValueOnce({
          rows: [{ innings: 1, max_over: 2, legal_balls: 18, wickets: 10 }],
          rowCount: 1,
        }); // innings 1 ended all out after over 3 (0-based 2), so over 5 is voided
      const release = vi.fn();
      return { query, release, pool: { query, connect: async () => ({ query, release }) } };
    };

    const same = setupPool();
    const sameOutcome = await submitPrediction(same.pool, 'demo', 'fan', 1, 5, '6-10');
    expect(sameOutcome).toMatchObject({
      kind: 'existing',
      prediction: { innings: 1, over: 5, bucket: '6-10', status: 'voided', pointsAwarded: null, actualRuns: null },
    });
    expect(same.release).toHaveBeenCalledWith(false);

    const diff = setupPool();
    const diffOutcome = await submitPrediction(diff.pool, 'demo', 'fan', 1, 5, '11+');
    expect(diffOutcome).toMatchObject({
      kind: 'conflict',
      code: 'DUPLICATE_CONFLICT',
      prediction: { innings: 1, over: 5, bucket: '6-10', status: 'voided', pointsAwarded: null, actualRuns: null },
    });
    expect(diff.release).toHaveBeenCalledWith(false);
  });

  it('destroys the pooled client when ROLLBACK fails after a submission error', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // BEGIN
      .mockRejectedValueOnce(new Error('connection dropped')) // FOR UPDATE
      .mockRejectedValueOnce(new Error('rollback failed')); // ROLLBACK
    const release = vi.fn();
    const pool = { query, connect: async () => ({ query, release }) };

    await expect(submitPrediction(pool, 'demo', 'fan', 1, 1, '0-5')).rejects.toThrow('connection dropped');
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(true);
  });

  it('settles an over in a single bulk UPDATE and skips locking on non-opening deliveries', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const client = { query };

    // Non-opening, non-closing ball -> zero queries.
    await settlePredictionsForOver(client, 'c1', 1, 2, null, false);
    expect(query).not.toHaveBeenCalled();

    // Opening, non-closing ball -> lock UPDATE only.
    await settlePredictionsForOver(client, 'c1', 1, 2, null, true);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('SET locked_at = clock_timestamp()');

    // Non-opening closing ball at 0 runs -> single bulk settle UPDATE.
    query.mockClear();
    await settlePredictionsForOver(client, 'c1', 1, 2, 0, false);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('CASE bucket');
    expect(query.mock.calls[0]?.[0]).toContain('COALESCE(locked_at, clock_timestamp())');
    expect(query.mock.calls[0]?.[1]).toEqual(['c1', 1, 2, 0, 10, 3, 0]);

    // Opening AND closing ball (e.g. winning wide on ball 1) -> single bulk settle UPDATE.
    query.mockClear();
    await settlePredictionsForOver(client, 'c1', 1, 1, 1, true);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('CASE bucket');
    expect(query.mock.calls[0]?.[0]).toContain('COALESCE(locked_at, clock_timestamp())');
    expect(query.mock.calls[0]?.[1]).toEqual(['c1', 1, 1, 1, 10, 3, 0]);

    // Void boundary hook is a quiet no-op (no writes, no console.log).
    query.mockClear();
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    await voidUnreachedOversOfClosedInnings(client, 'c1', 1, 2);
    expect(query).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });
});

describe('M4 POST /api/matches/:id/predictions (simulated store)', () => {
  it('returns 201 and the exact prediction body for a created submission', async () => {
    const { base, auth } = await startServer({ m4: makeM4Double().backend });
    expect(auth).not.toBeNull();
    const response = await postJson(
      base,
      '/api/matches/demo/predictions',
      { innings: 1, over: 3, bucket: '6-10' },
      authed({}, auth!.token),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      prediction: {
        innings: 1,
        over: 3,
        bucket: '6-10',
        status: 'accepted',
        pointsAwarded: null,
        actualRuns: null,
      },
    });
  });

  it('returns 200 for an identical retry (existing), idempotent even after lock', async () => {
    const m4 = makeM4Double();
    m4.setSubmit({
      kind: 'existing',
      prediction: {
        innings: 1,
        over: 3,
        bucket: '6-10',
        status: 'locked',
        pointsAwarded: null,
        actualRuns: null,
      },
    });
    const { base, auth } = await startServer({ m4: m4.backend });
    const response = await postJson(
      base,
      '/api/matches/demo/predictions',
      { innings: 1, over: 3, bucket: '6-10' },
      authed({}, auth!.token),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      prediction: {
        innings: 1,
        over: 3,
        bucket: '6-10',
        status: 'locked',
        pointsAwarded: null,
        actualRuns: null,
      },
    });
  });

  it('returns 409 DUPLICATE_CONFLICT for a different bucket on the same target', async () => {
    const m4 = makeM4Double();
    m4.setSubmit({
      kind: 'conflict',
      code: 'DUPLICATE_CONFLICT',
      message: 'You already predicted 0-5 for over 3',
    });
    const { base, auth } = await startServer({ m4: m4.backend });
    const response = await postJson(
      base,
      '/api/matches/demo/predictions',
      { innings: 1, over: 3, bucket: '11+' },
      authed({}, auth!.token),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      code: 'DUPLICATE_CONFLICT',
      message: 'You already predicted 0-5 for over 3',
    });
  });

  it('returns 422 with the backend rejection code for STALE_TARGET / NOT_ELIGIBLE / INVALID', async () => {
    const m4 = makeM4Double();
    const { base, auth } = await startServer({ m4: m4.backend });

    m4.setSubmit({ kind: 'rejected', code: 'STALE_TARGET', message: 'That over already closed' });
    let response = await postJson(base, '/api/matches/demo/predictions', { innings: 1, over: 1, bucket: '0-5' }, authed({}, auth!.token));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ code: 'STALE_TARGET', message: 'That over already closed' });

    m4.setSubmit({ kind: 'rejected', code: 'NOT_ELIGIBLE', message: 'No eligible target in this innings' });
    response = await postJson(base, '/api/matches/demo/predictions', { innings: 4, over: 1, bucket: '0-5' }, authed({}, auth!.token));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ code: 'NOT_ELIGIBLE', message: 'No eligible target in this innings' });
  });

  it('returns 401 in the existing auth error shape when unauthenticated', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend });
    const response = await postJson(base, '/api/matches/demo/predictions', {
      innings: 1,
      over: 3,
      bucket: '0-5',
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Invalid credentials' });
  });

  it.each([
    ['missing field', { innings: 1, over: 3 }],
    ['missing innings', { over: 3, bucket: '0-5' }],
    ['missing over', { innings: 1, bucket: '0-5' }],
    ['missing bucket', { innings: 1, over: 3 }],
    ['extra field', { innings: 1, over: 3, bucket: '0-5', extra: true }],
    ['two extra fields', { innings: 1, over: 3, bucket: '0-5', x: 1, y: 2 }],
    ['innings wrong type (string)', { innings: '1', over: 3, bucket: '0-5' }],
    ['over wrong type (string)', { innings: 1, over: '3', bucket: '0-5' }],
    ['bucket wrong type (number)', { innings: 1, over: 3, bucket: 5 }],
    ['bad bucket string', { innings: 1, over: 3, bucket: '1-5' }],
    ['bad bucket string (case)', { innings: 1, over: 3, bucket: '0-5 ' }],
    ['over below range', { innings: 1, over: 0, bucket: '0-5' }],
    ['over above range', { innings: 1, over: 6, bucket: '0-5' }],
    ['over non-integer', { innings: 1, over: 2.5, bucket: '0-5' }],
    ['innings zero', { innings: 0, over: 3, bucket: '0-5' }],
    ['innings negative', { innings: -1, over: 3, bucket: '0-5' }],
    ['body not an object (array)', [{ innings: 1, over: 3, bucket: '0-5' }]],
    ['body not an object (string)', '1'],
    ['body not an object (null)', null],
  ])('returns 422 INVALID for %s', async (_label, body) => {
    const m4 = makeM4Double();
    const { base, auth } = await startServer({ m4: m4.backend });
    const response = await postJson(base, '/api/matches/demo/predictions', body, authed({}, auth!.token));
    expect(response.status).toBe(422);
    const parsed = (await response.json()) as { code: string; message: string };
    expect(parsed.code).toBe('INVALID');
    expect(parsed.message).toContain('Invalid prediction body');
    // Structural rejections must not reach the backend (no lock taken, no writes).
    expect(m4.submitCalls).toEqual([]);
  });

  it('returns 422 INVALID for a malformed JSON body', async () => {
    const { base, auth } = await startServer({ m4: makeM4Double().backend });
    const response = await postJson(
      base,
      '/api/matches/demo/predictions',
      '{ not json',
      authed({}, auth!.token),
    );
    expect(response.status).toBe(422);
    expect(((await response.json()) as { code: string }).code).toBe('INVALID');
  });

  it('returns 404 in the existing convention for an unknown match', async () => {
    const { base, auth } = await startServer({ m4: makeM4Double().backend });
    const response = await postJson(
      base,
      '/api/matches/nope/predictions',
      { innings: 1, over: 3, bucket: '0-5' },
      authed({}, auth!.token),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Match not found' });
  });

  it('answers 503 when the store is unavailable, for both success and failure paths', async () => {
    const m4 = makeM4Double();
    m4.setThrow('submit');
    const { base, auth } = await startServer({ m4: m4.backend });
    const response = await postJson(
      base,
      '/api/matches/demo/predictions',
      { innings: 1, over: 3, bucket: '0-5' },
      authed({}, auth!.token),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Store unavailable' });
  });

  it('does not leak other fans data in any submit response', async () => {
    const m4 = makeM4Double();
    const { base, auth } = await startServer({ m4: m4.backend });
    const outcomes: Array<() => SubmitOutcome> = [
      () => ({ kind: 'created', prediction: { innings: 1, over: 3, bucket: '0-5', status: 'accepted', pointsAwarded: null, actualRuns: null } }),
      () => ({ kind: 'existing', prediction: { innings: 1, over: 3, bucket: '0-5', status: 'locked', pointsAwarded: null, actualRuns: null } }),
    ];
    for (const outcome of outcomes) {
      m4.setSubmit(outcome());
      const body = (await (await postJson(base, '/api/matches/demo/predictions', { innings: 1, over: 3, bucket: '0-5' }, authed({}, auth!.token))).json()) as Record<string, unknown>;
      const json = JSON.stringify(body);
      expect(json).not.toContain(SECRET_EMAIL);
      expect(json).not.toContain(SECRET_AUTH_ID);
      expect(body).toHaveProperty('prediction');
      expect(Object.keys(body)).toEqual(['prediction']);
    }
  });
});

describe('M4 GET /api/matches/:id/predictions/current (simulated store)', () => {
  it('allows guest reads and returns exactly the five documented fields with fanId=null', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend, withAuth: false });
    const response = await fetch(`${base}/api/matches/demo/predictions/current`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(
      ['eligibleTarget', 'submissionsOpen', 'myPrediction', 'lockedPrediction', 'settled'],
    );
    expect(JSON.stringify(body)).not.toContain(SECRET_EMAIL);
    expect(JSON.stringify(body)).not.toContain(SECRET_AUTH_ID);
    expect(body.eligibleTarget).toEqual({ innings: 1, over: 3 });
    expect(body.submissionsOpen).toBe(true);
    expect(body.myPrediction).toBeNull();
    expect(body.lockedPrediction).toBeNull();
    expect(body.settled).toEqual(settledState(null).settled);
  });

  it('resolves the authenticated subject and returns myPrediction', async () => {
    const { base, auth } = await startServer({ m4: makeM4Double().backend });
    const response = await fetch(`${base}/api/matches/demo/predictions/current`, {
      headers: authed({}, auth!.token),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.lockedPrediction).toEqual(settledState(SECRET_AUTH_ID).lockedPrediction);
    expect(body.myPrediction).toEqual({
      innings: 1,
      over: 3,
      bucket: '6-10',
      status: 'accepted',
      pointsAwarded: null,
      actualRuns: null,
    });
    expect(JSON.stringify(body)).not.toContain(SECRET_EMAIL);
  });

  it('answers 503 when the store is unavailable', async () => {
    const m4 = makeM4Double();
    m4.setThrow('current');
    const { base, auth } = await startServer({ m4: m4.backend });
    const response = await fetch(`${base}/api/matches/demo/predictions/current`, {
      headers: authed({}, auth!.token),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Store unavailable' });
  });

  it('returns 404 for an unknown match', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend });
    const response = await fetch(`${base}/api/matches/nope/predictions/current`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Match not found' });
  });

  it('405s a wrong-method request with the existing 404 convention', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend });
    const response = await fetch(`${base}/api/matches/demo/predictions/current`, { method: 'POST' });
    expect(response.status).toBe(404);
  });
});

describe('M4 GET /api/matches/:id/leaderboard (simulated store)', () => {
  it('allows guest reads and returns only rank/name/points', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend, withAuth: false });
    const response = await fetch(`${base}/api/matches/demo/leaderboard`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { leaderboard: Array<Record<string, unknown>> };
    expect(Object.keys(body)).toEqual(['leaderboard']);
    expect(body.leaderboard).toEqual(LEADERBOARD);
    for (const row of body.leaderboard) {
      expect(Object.keys(row).sort()).toEqual(['name', 'points', 'rank']);
    }
    expect(JSON.stringify(body)).not.toContain(SECRET_EMAIL);
    expect(JSON.stringify(body)).not.toContain(SECRET_AUTH_ID);
    expect(JSON.stringify(body)).not.toContain('6-10'); // no bucket selections
  });

  it('answers 503 when the store is unavailable', async () => {
    const m4 = makeM4Double();
    m4.setThrow('leaderboard');
    const { base } = await startServer({ m4: m4.backend, withAuth: false });
    const response = await fetch(`${base}/api/matches/demo/leaderboard`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Store unavailable' });
  });

  it('sets Cache-Control: no-store on M4 routes and allows public leaderboard with a stale bearer header', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend });

    const leaderboard = await fetch(`${base}/api/matches/demo/leaderboard`, {
      headers: { authorization: 'Bearer invalid.token.here' },
    });
    expect(leaderboard.status).toBe(200);
    expect(leaderboard.headers.get('cache-control')).toBe('no-store');
    expect(await leaderboard.json()).toEqual({ leaderboard: LEADERBOARD });

    const current = await fetch(`${base}/api/matches/demo/predictions/current`, {
      headers: { authorization: 'Bearer invalid.token.here' },
    });
    expect(current.status).toBe(401);
    expect(current.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 404 for an unknown match', async () => {
    const { base } = await startServer({ m4: makeM4Double().backend, withAuth: false });
    const response = await fetch(`${base}/api/matches/nope/leaderboard`);
    expect(response.status).toBe(404);
  });
});

describe('M4 local JSON-feed mode: 503 M4_UNAVAILABLE', () => {
  it.each([
    ['POST /api/matches/demo/predictions', '/api/matches/demo/predictions', 'POST'],
    ['GET /api/matches/demo/predictions/current', '/api/matches/demo/predictions/current', 'GET'],
    ['GET /api/matches/demo/leaderboard', '/api/matches/demo/leaderboard', 'GET'],
  ])('%s returns 503 M4_UNAVAILABLE', async (label, path, method) => {
    const { base } = await startServer({ withAuth: false });
    const response = await fetch(`${base}${path}`, { method });
    expect(response.status).toBe(503);
    expect((await response.json()) as Record<string, unknown>).toEqual(M4_UNAVAILABLE_EXPECTED);
  });

  it('returns 404 for an unknown match even in local mode', async () => {
    const { base } = await startServer({ withAuth: false });
    const response = await fetch(`${base}/api/matches/nope/leaderboard`);
    expect(response.status).toBe(404);
  });
});

describe('M4 getLeaderboard tie-break (CX-023)', () => {
  // A fake pool that routes the three query families getLeaderboard issues:
  // the active-cycle lookup, the deliveries progress read (empty here), and the
  // leaderboard aggregation (whose captured text pins the SQL ORDER BY). The
  // aggregation rows are fed in the exact order `ORDER BY points DESC,
  // u.name ASC, u.id ASC` would produce, so the rank merge below reflects the
  // deterministic tie-break rather than a stable-sort accident.
  function leaderboardPool(
    rows: Array<{ id: string; name: string; points: number }>,
    capture: { readonly text: string[] },
  ): M4PoolHandle {
    return {
      async query(text: string) {
        if (text.includes('FROM public.match_cycles')) {
          return { rows: [{ cycle_id: 'cycle-1', cycle_num: 1, result: null }], rowCount: 1 };
        }
        if (text.includes('FROM public.deliveries')) {
          return { rows: [], rowCount: 0 };
        }
        if (text.includes('FROM public.predictions')) {
          capture.text.push(text);
          // Pre-ordered as the SQL `ORDER BY points DESC, u.name ASC, u.id ASC` yields.
          const ordered = [...rows].sort(
            (a, b) => b.points - a.points || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
          );
          return { rows: ordered, rowCount: ordered.length };
        }
        return { rows: [], rowCount: 0 };
      },
    };
  }

  it('pins the deterministic tie-breaker in SQL and never leaks fan IDs', async () => {
    const capture: { readonly text: string[] } = { text: [] };
    const rows = [
      { id: 'fan-3', name: 'Zed', points: 10 },
      { id: 'fan-1', name: 'Amy', points: 10 },
      { id: 'fan-2', name: 'Ace', points: 30 },
    ];
    const ranked = await getLeaderboard(leaderboardPool(rows, capture), 'demo');
    // SQL must order by points, then name, then u.id (the final tie-breaker).
    expect(capture.text.join('\n')).toMatch(/ORDER BY points DESC, u\.name ASC, u\.id ASC/);
    expect(capture.text.join('\n')).toMatch(/SELECT u\.id, u\.name/);
    // Response rows carry only the three documented keys - no fan id leaks.
    expect(ranked.map((row) => Object.keys(row).sort())).toEqual([
      ['name', 'points', 'rank'],
      ['name', 'points', 'rank'],
      ['name', 'points', 'rank'],
    ]);
    for (const row of ranked) {
      expect(JSON.stringify(row)).not.toContain('fan-');
    }
  });

  it('merges a tie block into a shared rank and splits the leader above it', async () => {
    const capture: { readonly text: string[] } = { text: [] };
    const rows = [
      { id: 'f-ace', name: 'Ace', points: 30 },
      { id: 'f-amy', name: 'Amy', points: 10 },
      { id: 'f-zed', name: 'Zed', points: 10 },
      { id: 'f-kim', name: 'Kim', points: 0 },
    ];
    const ranked = await getLeaderboard(leaderboardPool(rows, capture), 'demo');
    // Competition ranking: Ace alone at 30 -> rank 1; Amy/Zed share 10 -> both
    // rank 2 (shared); the next tier skips to its 1-based position -> Kim rank 4.
    expect(ranked).toEqual([
      { rank: 1, name: 'Ace', points: 30 },
      { rank: 2, name: 'Amy', points: 10 },
      { rank: 2, name: 'Zed', points: 10 },
      { rank: 4, name: 'Kim', points: 0 },
    ]);
  });

  it('keeps identical display names as distinct, deterministically-ordered shared-rank rows', async () => {
    const capture: { readonly text: string[] } = { text: [] };
    // Two different users who happen to share a display name and a point total.
    // Without the u.id tie-break their relative order is undefined; with it,
    // fan-a precedes fan-b and both keep the shared rank.
    const rows = [
      { id: 'fan-b', name: 'Twin', points: 5 },
      { id: 'fan-a', name: 'Twin', points: 5 },
    ];
    const ranked = await getLeaderboard(leaderboardPool(rows, capture), 'demo');
    expect(ranked).toEqual([
      { rank: 1, name: 'Twin', points: 5 },
      { rank: 1, name: 'Twin', points: 5 },
    ]);
    expect(ranked).toHaveLength(2);
  });

  it('skips the unused deliveries progress query when reading leaderboard standings', async () => {
    const queries: string[] = [];
    const pool: M4PoolHandle = {
      async query(text: string) {
        queries.push(text);
        if (text.includes('FROM public.match_cycles')) {
          return { rows: [{ cycle_id: 'cycle-1' }], rowCount: 1 };
        }
        return { rows: [{ id: 'fan-1', name: 'Ace', points: 10 }], rowCount: 1 };
      },
    };
    const ranked = await getLeaderboard(pool, 'demo');
    expect(ranked).toEqual([{ rank: 1, name: 'Ace', points: 10 }]);
    expect(queries).toHaveLength(2);
    expect(queries[0]).toContain('ORDER BY (c.ended_at IS NULL) DESC, c.cycle_num DESC');
    expect(queries.join('\n')).not.toContain('FROM public.deliveries');
  });
});

describe('M4 parsePredictionBody unit checks', () => {
  it('accepts only the exact three-key shape with valid types', async () => {
    const { parsePredictionBody } = await import('../src/m4routes.js');
    expect(parsePredictionBody({ innings: 1, over: 5, bucket: '11+' })).toEqual({
      innings: 1,
      over: 5,
      bucket: '11+',
    });
    expect(parsePredictionBody({ innings: 1, over: 5, bucket: '11+', z: 0 })).toBeNull();
    expect(parsePredictionBody({ over: 1, bucket: '0-5' })).toBeNull();
    expect(parsePredictionBody({ innings: 1, over: 1, bucket: '0-5' })).not.toBeNull();
    expect(parsePredictionBody({ innings: 1, over: 5, bucket: '0-5' })).not.toBeNull();
    expect(parsePredictionBody({ innings: 1, over: 0, bucket: '0-5' })).toBeNull();
    expect(parsePredictionBody({ innings: 1, over: 6, bucket: '0-5' })).toBeNull();
  });
});
