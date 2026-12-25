import { initialScoreboardState, scoreboardReducer } from './reducer';
import type {
  Clock,
  MatchTransport,
  OnlineEvents,
  Rng,
  ScoreboardAction,
  ScoreboardState,
  SocketConnection,
} from './types';

const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 5000;

export interface MatchConnectionOptions {
  readonly transport: MatchTransport;
  readonly clock: Clock;
  readonly rng: Rng;
  readonly onlineEvents?: OnlineEvents | undefined;
  readonly initialState?: ScoreboardState | undefined;
}

export interface MatchConnectionController {
  start(): void;
  retry(): void;
  dispose(): void;
  getState(): ScoreboardState;
  subscribe(listener: (state: ScoreboardState) => void): () => void;
}

/**
 * Deterministic Mulberry32 PRNG returning numbers in [0, 1).
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * W06 backoff schedule: 500ms, 1000ms, 2000ms, 4000ms, capped at 5000ms,
 * with bounded deterministic jitter (0.85x..1.15x) strictly capped at 5000ms.
 */
export function computeBackoffDelayMs(attempt: number, rng: Rng): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  const base = Math.min(BASE_BACKOFF_MS * 2 ** safeAttempt, MAX_BACKOFF_MS);
  const rawSample = rng();
  const sample = Number.isFinite(rawSample) ? Math.max(0, Math.min(1, rawSample)) : 0;
  const jitterFactor = 0.85 + 0.3 * sample;
  return Math.min(MAX_BACKOFF_MS, Math.round(base * jitterFactor));
}

export function createMatchConnection(
  options: MatchConnectionOptions,
): MatchConnectionController {
  let state: ScoreboardState = options.initialState ?? initialScoreboardState();
  const listeners = new Set<(nextState: ScoreboardState) => void>();

  let disposed = false;
  let sessionToken = 0;
  let currentSocketToken = 0;
  let activeSocket: SocketConnection | null = null;
  let reconnectTimer: unknown = null;
  let reconnectAttempt = 0;
  let unsubscribeOnline: (() => void) | null = null;

  function dispatch(action: ScoreboardAction): void {
    const next = scoreboardReducer(state, action);
    if (next !== state) {
      state = next;
      for (const listener of [...listeners]) {
        listener(state);
      }
    }
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
      options.clock.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function closeActiveSocket(): void {
    currentSocketToken += 1;
    const socketToClose = activeSocket;
    activeSocket = null;
    if (socketToClose !== null) {
      socketToClose.close();
    }
  }

  function scheduleReconnect(): void {
    if (disposed || !state.hasSnapshot) {
      return;
    }
    clearReconnectTimer();
    const delayMs = computeBackoffDelayMs(reconnectAttempt, options.rng);
    reconnectAttempt += 1;
    reconnectTimer = options.clock.setTimeout(() => {
      reconnectTimer = null;
      if (disposed || !state.hasSnapshot) {
        return;
      }
      openSocket();
    }, delayMs);
  }

  function openSocket(): void {
    if (disposed || !state.hasSnapshot || state.matchId === null) {
      return;
    }
    closeActiveSocket();
    const socketToken = ++currentSocketToken;
    dispatch({ type: 'CONNECTION_STATUS_CHANGED', status: 'connecting' });

    const matchId = state.matchId;
    const since = state.lastAppliedCursor;
    let socketHandle: SocketConnection | null = null;
    let closedDueToError = false;

    const isSocketActive = (): boolean =>
      !disposed && socketToken === currentSocketToken;

    const handleDisconnect = (fromError: boolean): void => {
      if (!isSocketActive()) {
        return;
      }
      currentSocketToken += 1;
      const toClose = socketHandle;
      socketHandle = null;
      activeSocket = null;
      if (fromError) {
        closedDueToError = true;
        if (toClose !== null) {
          toClose.close();
        }
      }
      if (disposed) {
        return;
      }
      dispatch({ type: 'CONNECTION_STATUS_CHANGED', status: 'reconnecting' });
      scheduleReconnect();
    };

    const createdSocket = options.transport.connectSocket(
      { matchId, since },
      {
        onOpen() {
          if (!isSocketActive()) {
            return;
          }
          reconnectAttempt = 0;
          dispatch({ type: 'CONNECTION_STATUS_CHANGED', status: 'connected' });
        },
        onBall(frame) {
          if (!isSocketActive()) {
            return;
          }
          dispatch({ type: 'BALL_RECEIVED', frame });
        },
        onClose() {
          handleDisconnect(false);
        },
        onError() {
          handleDisconnect(true);
        },
      },
    );

    if (!isSocketActive()) {
      if (closedDueToError || disposed || socketToken !== currentSocketToken) {
        createdSocket.close();
      }
      return;
    }

    socketHandle = createdSocket;
    activeSocket = createdSocket;
  }

  if (options.onlineEvents !== undefined) {
    unsubscribeOnline = options.onlineEvents.subscribe(() => {
      if (
        disposed ||
        !state.hasSnapshot ||
        state.connectionStatus !== 'reconnecting' ||
        reconnectTimer === null
      ) {
        return;
      }
      clearReconnectTimer();
      openSocket();
    });
  }

  function start(): void {
    if (disposed) {
      return;
    }
    clearReconnectTimer();
    closeActiveSocket();
    reconnectAttempt = 0;
    const token = ++sessionToken;
    dispatch({ type: 'SNAPSHOT_REQUESTED' });

    void options.transport.fetchSnapshot().then(
      (snapshot) => {
        if (disposed || token !== sessionToken) {
          return;
        }
        dispatch({ type: 'SNAPSHOT_LOADED', snapshot });
        if (state.loadStatus !== 'ready' || !state.hasSnapshot || state.matchId === null) {
          return;
        }
        openSocket();
      },
      (err: unknown) => {
        if (disposed || token !== sessionToken) {
          return;
        }
        const message =
          err instanceof Error && err.message.trim().length > 0
            ? err.message
            : 'Unable to load match snapshot.';
        dispatch({ type: 'SNAPSHOT_FAILED', message });
      },
    );
  }

  function retry(): void {
    if (disposed || state.loadStatus !== 'error') {
      return;
    }
    start();
  }

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    sessionToken += 1;
    clearReconnectTimer();
    closeActiveSocket();
    if (unsubscribeOnline !== null) {
      unsubscribeOnline();
      unsubscribeOnline = null;
    }
    listeners.clear();
  }

  function getState(): ScoreboardState {
    return state;
  }

  function subscribe(listener: (nextState: ScoreboardState) => void): () => void {
    if (disposed) {
      return () => {};
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    start,
    retry,
    dispose,
    getState,
    subscribe,
  };
}
