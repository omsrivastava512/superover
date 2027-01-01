import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { answerMatch, readQuestion, selectFacts } from './ask.js';
import { createAuthHandler, requireAuth, type AuthOptions } from './auth/index.js';
import { readHistory } from './store.js';
import type { HealthStatus, Store } from './types.js';

export interface HttpHandlerOptions {
  readonly auth?: AuthOptions | undefined;
  readonly frontendOrigin?: string | undefined;
  readonly store: Store;
  readonly validMatchIds: ReadonlySet<string>;
  readonly getHealth: () => HealthStatus;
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

/**
 * Core HTTP request handler preserving the organizer brief's exact routes:
 * - `GET /api/health` → exactly `{"status":"ok"}` (200) or 503 when unhealthy (I08)
 * - `HEAD /api/health` → same health status as GET, without a response body
 * - `GET /api/matches` → `{"matches":[{"id":"demo"}]}` (DLOG-007)
 * - `GET /api/matches/:id/balls?since=<seq>` → `{"balls":[...]}` exclusive ascending (omitted since defaults to 0)
 * - `GET /api/matches/:id/balls?cycle=current` → same envelope, active cycle only, both innings
 *
 * Explicitly NOT implemented in this slice:
 * - `POST /api/matches/:id/simulate` (DLOG-009: M1 auth + D14 open)
 */
export function createHttpHandler(options: HttpHandlerOptions) {
  const handleAuth = createAuthHandler(options.auth);
  const matchesList = Array.from(options.validMatchIds, (id) => ({ id }));
  const matchesBody = JSON.stringify({ matches: matchesList });
  const askRouteRe = /^\/api\/matches\/([^/]+)\/ask$/;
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

    const askMatch = askRouteRe.exec(pathname);
    if (req.method === 'POST' && askMatch !== null) {
      res.setHeader('Cache-Control', 'no-store');
      if (!await requireAuth(req, res)) return;
      let matchId: string;
      try {
        matchId = decodeURIComponent(askMatch[1]!);
      } catch {
        sendJson(res, 400, '{"error":"Invalid match id"}');
        return;
      }
      if (!options.validMatchIds.has(matchId)) {
        sendJson(res, 404, '{"error":"Match not found"}');
        return;
      }
      const question = await readQuestion(req).catch(() => null);
      if (!question) {
        res.setHeader('Connection', 'close');
        sendJson(res, 400, '{"error":"Invalid question"}');
        return;
      }
      try {
        const selection = await selectFacts(question);
        const answer = answerMatch(options.store, matchId, selection);
        sendJson(res, 200, JSON.stringify({ answer }));
      } catch {
        res.setHeader('Retry-After', '30');
        sendJson(res, 503, '{"error":"Ask unavailable"}');
      }
      return;
    }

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
