import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { createAuthHandler, requireAuth, type AuthOptions } from './auth/index.js';
import { parsePredictionBody, type M4Backend } from './m4routes.js';
import { readHistory } from './store.js';
import type { HealthStatus, Store } from './types.js';

export interface HttpHandlerOptions {
  readonly auth?: AuthOptions | undefined;
  readonly frontendOrigin?: string | undefined;
  readonly store: Store;
  readonly validMatchIds: ReadonlySet<string>;
  readonly getHealth: () => HealthStatus;
  readonly m4?: M4Backend | undefined;
}

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function applyCors(req: IncomingMessage, res: ServerResponse, frontendOrigin?: string): void {
  const origin = req.headers.origin;
  if (origin && (LOCALHOST_ORIGIN_RE.test(origin) || origin === frontendOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
}

function sendJson(res: ServerResponse, statusCode: number, body: string): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(body);
}

function parseSinceQuery(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return 0;
  }
  if (!/^\d+$/.test(raw.trim())) {
    return null;
  }
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(value) || value < 0) {
    return null;
  }
  return value;
}

const m4RouteRe = /^\/api\/matches\/([^/]+)\/(predictions(?:\/current)?|leaderboard)$/;

const M4_UNAVAILABLE_BODY = JSON.stringify({
  code: 'M4_UNAVAILABLE',
  message:
    'Predictions and leaderboard require PostgreSQL; this feed is running without a database.',
});

const M4_MAX_BODY_BYTES = 16 * 1024;

/**
 * Serialize only the documented wire fields. The backend's record types are
 * contractually exactly these fields, but the route layer re-picks them so
 * no backend-internal field (auth ids, emails, other fans' buckets) can
 * reach the client even if the backend drifts.
 */
function recordToJson(record: {
  readonly innings: number;
  readonly over: number;
  readonly bucket: string;
  readonly status: string;
  readonly pointsAwarded: number | null;
  readonly actualRuns: number | null;
}): Record<string, unknown> {
  return {
    innings: record.innings,
    over: record.over,
    bucket: record.bucket,
    status: record.status,
    pointsAwarded: record.pointsAwarded,
    actualRuns: record.actualRuns,
  };
}

function leaderboardRowToJson(row: { readonly rank: number; readonly name: string; readonly points: number }): Record<string, unknown> {
  return { rank: row.rank, name: row.name, points: row.points };
}

type ReadBodyResult =
  | { readonly kind: 'value'; readonly value: unknown }
  | { readonly kind: 'error'; readonly status: 413 | 422; readonly message: string };

async function readJsonBody(req: IncomingMessage): Promise<ReadBodyResult> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > M4_MAX_BODY_BYTES) {
        return { kind: 'error', status: 413, message: 'Request too large' };
      }
      chunks.push(chunk);
    }
  } catch {
    return { kind: 'error', status: 422, message: 'Invalid prediction body' };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    return { kind: 'value', value: JSON.parse(text) };
  } catch {
    return {
      kind: 'error',
      status: 422,
      message: 'Invalid prediction body: request must be a JSON object',
    };
  }
}

async function handleM4Routes(
  options: HttpHandlerOptions,
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
): Promise<boolean> {
  const m4Match = m4RouteRe.exec(pathname);
  if (m4Match === null) return false;
  res.setHeader('Cache-Control', 'no-store');
  let matchId: string;
  try {
    matchId = decodeURIComponent(m4Match[1]!);
  } catch {
    sendJson(res, 400, '{"error":"Invalid match id"}');
    return true;
  }
  if (!options.validMatchIds.has(matchId)) {
    sendJson(res, 404, '{"error":"Match not found"}');
    return true;
  }

  const route = m4Match[2]!;
  const m4 = options.m4;
  if (m4 === undefined) {
    // Local JSON-feed mode: M4 requires PostgreSQL. Answer explicitly, not 404.
    sendJson(res, 503, M4_UNAVAILABLE_BODY);
    return true;
  }

  if (req.method !== (route === 'predictions' ? 'POST' : 'GET')) {
    sendJson(res, 404, '{"error":"Not found"}');
    return true;
  }

  if (route === 'predictions') {
    // Authentication happens BEFORE the backend is invoked (which takes the
    // transaction lock). Admins inherit fan permissions: `requireAuth`
    // accepts admin-role subjects too; only guests (no valid bearer) get 401
    // in the existing auth error shape.
    const user = await requireAuth(req, res);
    if (user === null) return true; // 401/503 already written by requireAuth
    const fanId = user.userId;

    const body = await readJsonBody(req);
    if (body.kind === 'error') {
      sendJson(res, body.status, JSON.stringify({ code: 'INVALID', message: body.message }));
      return true;
    }
    const parsed = parsePredictionBody(body.value);
    if (parsed === null) {
      sendJson(
        res,
        422,
        JSON.stringify({
          code: 'INVALID',
          message:
            'Invalid prediction body: expected exactly {innings: integer >= 1, over: integer 1..5, bucket: "0-5" | "6-10" | "11+"}',
        }),
      );
      return true;
    }

    let outcome;
    try {
      outcome = await m4.submitPrediction(matchId, fanId, parsed.innings, parsed.over, parsed.bucket);
    } catch {
      sendJson(res, 503, '{"error":"Store unavailable"}');
      return true;
    }

    switch (outcome.kind) {
      case 'created':
      case 'existing': {
        const record = outcome.prediction;
        // A created/existing outcome without a record is a backend contract
        // violation: fail closed, never fabricate a prediction.
        if (record === undefined) {
          sendJson(res, 503, '{"error":"Store unavailable"}');
          return true;
        }
        sendJson(
          res,
          outcome.kind === 'created' ? 201 : 200,
          JSON.stringify({ prediction: recordToJson(record) }),
        );
        return true;
      }
      case 'conflict':
        sendJson(
          res,
          409,
          JSON.stringify({
            code: outcome.code ?? 'DUPLICATE_CONFLICT',
            message: outcome.message ?? 'Conflicting duplicate prediction for the same target',
          }),
        );
        return true;
      case 'rejected':
      default:
        sendJson(
          res,
          422,
          JSON.stringify({
            code: outcome.code ?? 'INVALID',
            message: outcome.message ?? 'Prediction rejected',
          }),
        );
        return true;
    }
  }

  // GET routes: guests are allowed. `predictions/current` resolves the signed-in
  // subject when a bearer header is present (so a stale/expired token fails with
  // 401 rather than silently appearing as guest). `leaderboard` is identical for
  // guests and signed-in fans, so it never rejects an expired bearer header.
  let user: Awaited<ReturnType<typeof requireAuth>> | null = null;
  if (route === 'predictions/current' && req.headers.authorization !== undefined) {
    user = await requireAuth(req, res);
    if (user === null) return true; // 401/503 already written by requireAuth
  }

  try {
    if (route === 'predictions/current') {
      const state = await m4.getCurrentPredictionState(matchId, user?.userId ?? null);
      sendJson(
        res,
        200,
        JSON.stringify({
          eligibleTarget:
            state.eligibleTarget === null
              ? null
              : {
                  innings: state.eligibleTarget.innings,
                  over: state.eligibleTarget.over,
                },
          submissionsOpen: state.submissionsOpen,
          myPrediction:
            state.myPrediction === null ? null : recordToJson(state.myPrediction),
          lockedPrediction:
            state.lockedPrediction === null ? null : recordToJson(state.lockedPrediction),
          settled: state.settled.map((record) => recordToJson(record)),
        }),
      );
    } else {
      const leaderboard = await m4.getLeaderboard(matchId);
      sendJson(
        res,
        200,
        JSON.stringify({ leaderboard: leaderboard.map(leaderboardRowToJson) }),
      );
    }
  } catch {
    sendJson(res, 503, '{"error":"Store unavailable"}');
  }
  return true;
}

/**
 * Core HTTP request handler preserving the organizer brief's exact routes:
 * - `GET /api/health` → exactly `{"status":"ok"}` (200) or 503 when unhealthy (I08)
 * - `HEAD /api/health` → same health status as GET, without a response body
 * - `GET /api/matches` → `{"matches":[{"id":"demo"}]}` (DLOG-007)
 *
 * - `GET /api/matches/:id/balls?since=<seq>` → `{"balls":[...]}` exclusive ascending (omitted since defaults to 0)
 * - `GET /api/matches/:id/balls?cycle=current` → same envelope, active cycle only, both innings
 *
 * - M4: `POST /api/matches/:id/predictions`,
 *   `GET /api/matches/:id/predictions/current`, `GET /api/matches/:id/leaderboard`
 *
 * Explicitly NOT implemented in this slice:
 * - `POST /api/matches/:id/simulate` (DLOG-009: M1 auth + D14 open)
 */
export function createHttpHandler(options: HttpHandlerOptions) {
  const handleAuth = createAuthHandler(options.auth);
  const matchesList = Array.from(options.validMatchIds, (id) => ({ id }));
  const matchesBody = JSON.stringify({ matches: matchesList });
  const ballsRouteRe = /^\/api\/matches\/([^/]+)\/balls$/;

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    applyCors(req, res, options.frontendOrigin);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const rawUrl = req.url ?? '/';
    let url: URL;
    try {
      url = new URL(rawUrl, 'http://localhost');
    } catch {
      sendJson(res, 400, '{"error":"Invalid request URL"}');
      return;
    }
    const pathname = url.pathname;
    if (await handleAuth(req, res, pathname)) return;

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/health') {
      const health = options.getHealth();
      if (health.ok) {
        sendJson(res, 200, '{"status":"ok"}');
      } else {
        sendJson(res, 503, JSON.stringify({ status: 'error', error: health.reason }));
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/matches') {
      sendJson(res, 200, matchesBody);
      return;
    }

    if (await handleM4Routes(options, req, res, pathname)) return;

    const ballsMatch = ballsRouteRe.exec(pathname);
    if (req.method === 'GET' && ballsMatch !== null) {
      let matchId: string;
      try {
        matchId = decodeURIComponent(ballsMatch[1]!);
      } catch {
        sendJson(res, 400, '{"error":"Invalid match id"}');
        return;
      }

      if (!options.validMatchIds.has(matchId)) {
        sendJson(res, 404, '{"error":"Match not found"}');
        return;
      }

      const cycle = url.searchParams.get('cycle');
      if (cycle !== null && (cycle !== 'current' || url.searchParams.getAll('cycle').length !== 1)) {
        sendJson(res, 400, '{"error":"Invalid cycle selector"}');
        return;
      }
      if (cycle !== null && url.searchParams.has('since')) {
        sendJson(res, 400, '{"error":"Cannot combine cycle and since"}');
        return;
      }

      const since = parseSinceQuery(url.searchParams.get('since'));
      if (since === null) {
        sendJson(res, 400, '{"error":"Invalid since cursor"}');
        return;
      }

      try {
        if (!options.store.isAvailable()) throw new Error('Store unavailable');
        if (cycle === 'current') {
          // Capture the active cycle and its committed deliveries without awaiting.
          // Both stores expose a synchronous cycle read; no lifetime history replay.
          res.setHeader('Cache-Control', 'no-store');
          const head = options.store.getWatermark();
          const active = options.store.getActiveCycle(matchId);
          const balls = active === null ? [] : options.store.getBallsForCycle(matchId, active.matchCycle);
          // PostgreSQL restore can update the watermark and cycle cache across awaits.
          // Never bootstrap from an incomplete or mixed generation of that cache.
          if (head === 0 ? balls.length !== 0 : balls.at(-1)?.seq !== head) {
            throw new Error('Inconsistent current cycle watermark');
          }
          if (balls.some((entry, index) =>
            entry.matchCycle !== active?.matchCycle ||
            entry.credit.matchId !== matchId ||
            entry.frame.seq !== entry.seq ||
            (index > 0 && entry.seq !== balls[index - 1]!.seq + 1)
          )) {
            throw new Error('Inconsistent current cycle deliveries');
          }
          sendJson(res, 200, JSON.stringify({ balls: balls.map((entry) => entry.frame) }));
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        let prefix = '{"balls":[';
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        for await (const batch of readHistory(options.store, matchId, since)) {
          if (res.destroyed) return;
          const frames = batch.map((entry) => JSON.stringify(entry.frame)).join(',');
          if (!res.write(prefix + frames)) await once(res, 'drain', { signal: abort.signal });
          prefix = ',';
        }
        res.end(prefix === ',' ? ']}' : '{"balls":[]}');
      } catch {
        if (res.headersSent || res.destroyed) {
          res.destroy();
          return;
        }
        sendJson(res, 503, '{"error":"Store unavailable"}');
      }
      return;
    }

    sendJson(res, 404, '{"error":"Not found"}');
  };
}
