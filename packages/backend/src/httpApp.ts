import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { readHistory } from './store.js';
import type { HealthStatus, Store } from './types.js';

export interface HttpHandlerOptions {
  readonly store: Store;
  readonly validMatchIds: ReadonlySet<string>;
  readonly getHealth: () => HealthStatus;
}

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function applyDevCors(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && LOCALHOST_ORIGIN_RE.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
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
 * - `GET /api/matches/:id/balls?since=<seq>` → `{"balls":[...]}` exclusive ascending
 *
 * Explicitly NOT implemented in this slice:
 * - `POST /api/matches/:id/simulate` (DLOG-009: M1 auth + D14 open)
 */
export function createHttpHandler(options: HttpHandlerOptions) {
  const matchesList = Array.from(options.validMatchIds, (id) => ({ id }));
  const matchesBody = JSON.stringify({ matches: matchesList });
  const ballsRouteRe = /^\/api\/matches\/([^/]+)\/balls$/;

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    applyDevCors(req, res);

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

      const since = parseSinceQuery(url.searchParams.get('since'));
      if (since === null) {
        sendJson(res, 400, '{"error":"Invalid since cursor"}');
        return;
      }

      try {
        if (!options.store.isAvailable()) throw new Error('Store unavailable');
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
