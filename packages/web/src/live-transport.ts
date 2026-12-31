import type {
  BallFrame,
  BallRow,
  MatchSnapshot,
  MatchTransport,
  SocketConnection,
  SocketHandlers,
} from './types';

export const DEFAULT_API_BASE_URL = 'http://localhost:5198';
export const DEFAULT_LIVE_MATCH_ID = 'demo';
const MAX_SNAPSHOT_BALLS = 20;

export type TransportMode = 'fixture' | 'live';

export interface TransportConfig {
  readonly mode: TransportMode;
  readonly apiBaseUrl: string;
}

export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : DEFAULT_API_BASE_URL;
}

export function parseTransportConfig(search: string): TransportConfig {
  const normalized = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalized);
  const modeParam = params.get('transport')?.trim().toLowerCase();
  const mode: TransportMode = modeParam === 'live' ? 'live' : 'fixture';
  const apiParam = params.get('api');
  const apiBaseUrl =
    apiParam !== null && apiParam.trim().length > 0
      ? normalizeApiBaseUrl(apiParam)
      : DEFAULT_API_BASE_URL;
  return { mode, apiBaseUrl };
}

export function toWebSocketBaseUrl(apiBaseUrl: string): string {
  const normalized = normalizeApiBaseUrl(apiBaseUrl);
  if (normalized.startsWith('https://')) {
    return `wss://${normalized.slice('https://'.length)}`;
  }
  if (normalized.startsWith('http://')) {
    return `ws://${normalized.slice('http://'.length)}`;
  }
  return normalized;
}

function toBallRow(frame: BallFrame): BallRow {
  if (frame.overLabel !== undefined) {
    return {
      seq: frame.seq,
      deliveryType: frame.deliveryType,
      runsDelta: frame.runsDelta,
      wicketDelta: frame.wicketDelta,
      label: frame.label,
      overLabel: frame.overLabel,
    };
  }
  return {
    seq: frame.seq,
    deliveryType: frame.deliveryType,
    runsDelta: frame.runsDelta,
    wicketDelta: frame.wicketDelta,
    label: frame.label,
  };
}

function isBallFrame(value: unknown): value is BallFrame {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<BallFrame>;
  return (
    candidate.type === 'ball' &&
    (candidate.inningsNumber === undefined || candidate.inningsNumber === 1 || candidate.inningsNumber === 2) &&
    typeof candidate.seq === 'number' &&
    Number.isInteger(candidate.seq) &&
    candidate.seq >= 1 &&
    (candidate.deliveryType === 'legal' ||
      candidate.deliveryType === 'wide' ||
      candidate.deliveryType === 'no-ball') &&
    typeof candidate.runsDelta === 'number' &&
    Number.isInteger(candidate.runsDelta) &&
    candidate.runsDelta >= 0 &&
    (candidate.wicketDelta === 0 || candidate.wicketDelta === 1) &&
    (candidate.deliveryType === 'legal' || candidate.wicketDelta === 0) &&
    typeof candidate.label === 'string' &&
    (candidate.overLabel === undefined || typeof candidate.overLabel === 'string')
  );
}

/**
 * Derives a `MatchSnapshot` for the scoreboard reducer from the brief's
 * `GET /api/matches/:id/balls?cycle=current` response. Both innings of the
 * current cycle are required to reconstruct the chase target.
 *
 * When persisted history spans multiple innings or match loops (D05 monotonic
 * persistent seq), each innings starts with an over-0 marker (`0.1` or `0.0`).
 * We isolate the slice starting from the last `0.` marker so derived
 * `runs`/`wickets`/`legalBalls` always represent the current innings and obey
 * the reducer's `wickets <= 10` invariant.
 */
export function deriveSnapshotFromBalls(
  matchId: string,
  balls: readonly BallFrame[],
): MatchSnapshot {
  if (balls.length === 0) {
    return {
      matchId,
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      lastSeq: 0,
      balls: [],
    };
  }

  const bySeq = new Map<number, BallFrame>();
  for (const ball of balls) {
    if (!bySeq.has(ball.seq)) {
      bySeq.set(ball.seq, ball);
    }
  }
  const ordered = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  const lastSeq = ordered[ordered.length - 1]!.seq;

  let inningsStartIndex = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    const overLabel = ordered[i]!.overLabel;
    if (overLabel !== undefined && /^0\./.test(overLabel)) {
      inningsStartIndex = i;
      break;
    }
  }

  const currentInningsBalls = ordered.slice(inningsStartIndex);
  const innings = ordered[ordered.length - 1]!.inningsNumber ??
    (Math.max(0, ordered.filter((ball) => /^0\./.test(ball.overLabel ?? '')).length - 1) % 2) + 1;
  let target: number | undefined;
  if (innings === 2) {
    let firstInningsRuns = 0;
    let nextSeq = ordered[inningsStartIndex]!.seq;
    for (let i = inningsStartIndex - 1; i >= 0; i--) {
      const ball = ordered[i]!;
      if (ball.inningsNumber !== 1 || ball.seq !== nextSeq - 1) break;
      firstInningsRuns += ball.runsDelta;
      if (ball.overLabel === '0.0' || ball.overLabel === '0.1') {
        target = firstInningsRuns + 1;
        break;
      }
      nextSeq = ball.seq;
    }
  }
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  for (const ball of currentInningsBalls) {
    runs += ball.runsDelta;
    wickets += ball.wicketDelta;
    if (ball.deliveryType === 'legal') {
      legalBalls += 1;
    }
  }

  const previousInningsBalls: BallRow[] = [];
  if (innings === 2) {
    for (let i = inningsStartIndex - 1; i >= 0; i--) {
      const ball = ordered[i]!;
      if (ball.inningsNumber === 2 || ball.seq !== ordered[i + 1]!.seq - 1) break;
      previousInningsBalls.push(toBallRow(ball));
      if (ball.overLabel === '0.0' || ball.overLabel === '0.1') break;
    }
    previousInningsBalls.reverse();
  }
  const chatBalls = currentInningsBalls.map(toBallRow);
  return {
    matchId,
    innings,
    ...(target !== undefined ? { target } : {}),
    runs,
    wickets: Math.min(10, wickets),
    legalBalls,
    lastSeq,
    balls: chatBalls.slice(-MAX_SNAPSHOT_BALLS),
    previousInningsBalls,
    chatBalls,
  };
}

/** Resolve deployment configuration without using visitor-controlled URL parameters. */
export function resolveLiveTransportOptions(config: {
  readonly apiBaseUrl?: string | undefined;
  readonly matchId?: string | undefined;
  readonly development: boolean;
  readonly origin: string;
}): { readonly apiBaseUrl: string; readonly matchId: string } {
  const configuredApi = config.apiBaseUrl?.trim();
  return {
    apiBaseUrl: normalizeApiBaseUrl(
      configuredApi || (config.development ? DEFAULT_API_BASE_URL : config.origin),
    ),
    matchId: config.matchId?.trim() || DEFAULT_LIVE_MATCH_ID,
  };
}

export interface LiveTransportOptions {
  readonly apiBaseUrl?: string | undefined;
  readonly matchId?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly WebSocketImpl?: typeof WebSocket | undefined;
}

/**
 * Live `MatchTransport` backed by the real SuperOver backend:
 * - `fetchSnapshot()` -> `GET /api/matches/:id/balls?cycle=current`
 * - `connectSocket()` -> `WS /ws?matchId=:id&since=<cursor>`
 *
 * Uses browser/Node native `fetch` and `WebSocket` (zero new web dependencies).
 */
export function createLiveTransport(
  options: LiveTransportOptions = {},
): MatchTransport {
  const apiBaseUrl = normalizeApiBaseUrl(options.apiBaseUrl ?? DEFAULT_API_BASE_URL);
  const wsBaseUrl = toWebSocketBaseUrl(apiBaseUrl);
  const matchId = options.matchId ?? DEFAULT_LIVE_MATCH_ID;
  const fetchFn = options.fetchImpl ?? fetch;
  const WsCtor = options.WebSocketImpl ?? WebSocket;

  return {
    async fetchSnapshot(): Promise<MatchSnapshot> {
      const url = `${apiBaseUrl}/api/matches/${encodeURIComponent(matchId)}/balls?cycle=current`;
      const response = await fetchFn(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch balls (${response.status})`);
      }
      const body = (await response.json()) as { balls?: unknown };
      if (!Array.isArray(body.balls)) {
        throw new Error('Invalid balls response payload');
      }
      const validFrames: BallFrame[] = [];
      for (const item of body.balls) {
        if (!isBallFrame(item)) {
          throw new Error('Invalid ball frame in response payload');
        }
        validFrames.push(item);
      }
      return deriveSnapshotFromBalls(matchId, validFrames);
    },

    connectSocket(params, handlers: SocketHandlers): SocketConnection {
      const url = `${wsBaseUrl}/ws?matchId=${encodeURIComponent(params.matchId)}&since=${params.since}`;
      const ws = new WsCtor(url);
      let closedByCaller = false;
      let notifiedClose = false;

      const handleOpen = () => {
        if (!closedByCaller) {
          handlers.onOpen();
        }
      };

      const handleMessage = (event: MessageEvent) => {
        if (closedByCaller || typeof event.data !== 'string') {
          return;
        }
        try {
          const parsed: unknown = JSON.parse(event.data);
          if (isBallFrame(parsed)) {
            handlers.onBall(parsed);
          }
        } catch {
          // Ignore malformed non-JSON messages.
        }
      };

      const handleClose = (event: CloseEvent) => {
        if (closedByCaller || notifiedClose) {
          return;
        }
        notifiedClose = true;
        handlers.onClose(event.reason || undefined);
      };

      const handleError = () => {
        if (closedByCaller || notifiedClose) {
          return;
        }
        notifiedClose = true;
        if (handlers.onError !== undefined) {
          handlers.onError();
        } else {
          handlers.onClose('WebSocket error');
        }
      };

      ws.addEventListener('open', handleOpen);
      ws.addEventListener('message', handleMessage);
      ws.addEventListener('close', handleClose);
      ws.addEventListener('error', handleError);

      return {
        close() {
          if (closedByCaller) {
            return;
          }
          closedByCaller = true;
          ws.removeEventListener('open', handleOpen);
          ws.removeEventListener('message', handleMessage);
          ws.removeEventListener('close', handleClose);
          ws.removeEventListener('error', handleError);
          try {
            ws.close();
          } catch {
            // Ignore close errors if socket is already closed/closing.
          }
        },
      };
    },
  };
}
