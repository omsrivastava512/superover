import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { readHistory } from './store.js';
import type { PersistedBall, Store } from './types.js';

interface ClientSession {
  readonly socket: WebSocket;
  readonly matchId: string;
  sentSeq: number;
  replaying: boolean;
  readonly pendingLive: { readonly seq: number; readonly payload: string }[];
}

export interface WsHubOptions {
  readonly store: Store;
  readonly validMatchIds: ReadonlySet<string>;
}

function parseNonNegativeInt(raw: string | null): number | null {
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
 * WebSocket hub providing ordered replay→live fan-out (W01–W03, M3).
 *
 * Single ordered send path per socket (W03):
 * 1. Register client session BEFORE reading the committed head from the store.
 * 2. Replay every persisted ball with `seq > since`, ascending.
 * 3. Drain any live frames queued during replay strictly above `sentSeq`.
 * 4. Continue streaming live frames using the exact same pre-serialized JSON
 *    string as replay (byte-identical guarantee for W02 dedup).
 *
 * DLOG-012: W06b (server-side slow-reader policy) is OPEN — uses Node/`ws`
 * default socket flow without an invented drop/evict rule.
 */
export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly store: Store;
  private readonly validMatchIds: ReadonlySet<string>;
  private readonly clients = new Set<ClientSession>();

  constructor(options: WsHubOptions) {
    this.store = options.store;
    this.validMatchIds = options.validMatchIds;
    this.wss = new WebSocketServer({ noServer: true });
  }

  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const rawUrl = request.url ?? '/';
    let url: URL;
    try {
      url = new URL(rawUrl, 'http://localhost');
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    this.wss.handleUpgrade(request, socket, head, (ws) => {
      void this.onConnection(ws, url);
    });
  }

  private async onConnection(ws: WebSocket, url: URL): Promise<void> {
    const matchId = url.searchParams.get('matchId') ?? '';
    if (!this.validMatchIds.has(matchId)) {
      ws.close(1008, 'Unknown match');
      return;
    }

    const since = parseNonNegativeInt(url.searchParams.get('since'));
    if (since === null) {
      ws.close(1008, 'Invalid since cursor');
      return;
    }

    // W03 Step 1: Register before reading committed head so no commit can slip
    // between replay read and live subscription.
    const session: ClientSession = {
      socket: ws,
      matchId,
      sentSeq: since,
      replaying: true,
      pendingLive: [],
    };
    this.clients.add(session);

    ws.on('close', () => {
      this.clients.delete(session);
    });
    ws.on('error', () => {
      this.clients.delete(session);
    });

    // W03 Step 2: Replay every persisted ball with seq > since, ascending.
    try {
      for await (const batch of readHistory(this.store, matchId, since)) {
        for (const entry of batch) {
          if (ws.readyState !== WebSocket.OPEN) return;
          const payload = JSON.stringify(entry.frame);
          if (ws.bufferedAmount > 64 * 1024) {
            await new Promise<void>((resolve, reject) => {
              ws.send(payload, (err) => err ? reject(err) : resolve());
            });
          } else {
            ws.send(payload);
          }
          session.sentSeq = entry.seq;
        }
      }
    } catch {
      this.clients.delete(session);
      ws.close(1011, 'Store unavailable');
      return;
    }

    // W03 Step 3: Drain live frames queued during replay, strictly above sentSeq.
    while (session.pendingLive.length > 0) {
      if (ws.readyState !== WebSocket.OPEN) {
        this.clients.delete(session);
        return;
      }
      const next = session.pendingLive.shift()!;
      if (next.seq > session.sentSeq) {
        ws.send(next.payload);
        session.sentSeq = next.seq;
      }
    }

    // W03 Step 4: Transition cleanly to direct live broadcast.
    session.replaying = false;
  }

  /**
   * Broadcast a committed ball to every connected client of that match.
   * Serializes the frame once so replay and live messages are byte-identical.
   */
  broadcast(entry: PersistedBall): void {
    const matchId = entry.credit.matchId;
    const payload = JSON.stringify(entry.frame);

    for (const session of this.clients) {
      if (session.matchId !== matchId) {
        continue;
      }
      if (session.socket.readyState !== WebSocket.OPEN) {
        this.clients.delete(session);
        continue;
      }
      if (session.replaying) {
        session.pendingLive.push({ seq: entry.seq, payload });
        continue;
      }
      if (entry.seq > session.sentSeq) {
        session.socket.send(payload);
        session.sentSeq = entry.seq;
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }

  close(): Promise<void> {
    for (const session of this.clients) {
      session.socket.close(1001, 'Server shutting down');
    }
    this.clients.clear();
    return new Promise((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
