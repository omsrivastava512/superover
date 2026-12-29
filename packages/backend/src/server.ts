import { createServer, type Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { AuthOptions } from './auth/index.js';
import { supabaseAuth, type AuthProvider } from './auth/provider.js';
import { freshRng, loadCalibratedWeights, type OutcomeWeights, type RngSource } from './domain.js';
import { createHttpHandler } from './httpApp.js';
import type { M4Backend } from './m4routes.js';
import {
  getLeaderboard,
  getCurrentPredictionState,
  submitPrediction,
  type M4TxHandle,
} from './predictions.js';
import {
  DEFAULT_MATCH_ID,
  DEFAULT_STALL_THRESHOLD_TICKS,
  DEFAULT_TICK_INTERVAL_MS,
  MatchSimulator,
} from './simulator.js';
import { JsonFileStore } from './store.js';
import { PostgresStore } from './postgresStore.js';
import type { Clock, Store } from './types.js';
import { WsHub } from './wsHub.js';

export const DEFAULT_PORT = 5198;
export const DEFAULT_HOST = '127.0.0.1';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (cb, delayMs) => setTimeout(cb, delayMs),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface BackendServerOptions {
  readonly auth?: AuthOptions | undefined;
  readonly authProvider?: AuthProvider | undefined;
  readonly frontendOrigin?: string | undefined;
  readonly render?: boolean | undefined;
  readonly dataDir?: string | undefined;
  readonly databaseUrl?: string | undefined;
  readonly databaseCa?: string | undefined;
  readonly port?: number | undefined;
  readonly host?: string | undefined;
  readonly matchId?: string | undefined;
  readonly tickIntervalMs?: number | undefined;
  readonly stallThresholdTicks?: number | undefined;
  readonly weights?: OutcomeWeights | undefined;
  readonly rng?: RngSource | undefined;
  readonly clock?: Clock | undefined;
  readonly autoSchedule?: boolean | undefined;
}

export interface RunningBackendServer<T extends Store = JsonFileStore> {
  readonly server: Server;
  readonly store: T;
  readonly simulator: MatchSimulator;
  readonly wsHub: WsHub;
  readonly port: number;
  readonly host: string;
  readonly baseUrl: string;
  readonly wsUrl: string;
  close(): Promise<void>;
}

function defaultDataDir(): string {
  // Always resolve to packages/backend/data regardless of src vs dist execution.
  if (THIS_DIR.endsWith('dist\\backend\\src') || THIS_DIR.endsWith('dist/backend/src')) {
    return resolve(THIS_DIR, '../../../data');
  }
  return resolve(THIS_DIR, '../data');
}

export function createBackendServer(options: BackendServerOptions & { databaseUrl: string }): Promise<RunningBackendServer<PostgresStore>>;
export function createBackendServer(options?: BackendServerOptions & { databaseUrl?: undefined }): Promise<RunningBackendServer>;
export function createBackendServer(options: BackendServerOptions): Promise<RunningBackendServer<Store>>;
export async function createBackendServer(
  options: BackendServerOptions = {},
): Promise<RunningBackendServer<Store>> {
  const matchId = options.matchId ?? DEFAULT_MATCH_ID;
  const host = options.host ?? DEFAULT_HOST;
  const port = options.port ?? DEFAULT_PORT;
  const dataDir = options.dataDir ?? defaultDataDir();
  const weights = options.weights ?? loadCalibratedWeights();
  const rng = options.rng ?? freshRng();
  const clock = options.clock ?? systemClock;
  const tickIntervalMs = options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS;
  const stallThresholdTicks = options.stallThresholdTicks ?? DEFAULT_STALL_THRESHOLD_TICKS;
  const autoSchedule = options.autoSchedule ?? true;

  const validMatchIds = new Set<string>([matchId]);
  const store = options.databaseUrl === undefined
    ? new JsonFileStore(dataDir)
    : await PostgresStore.open(matchId, options.databaseUrl, options.databaseCa);
  const wsHub = new WsHub({ store, validMatchIds });

  const simulator = new MatchSimulator({
    store,
    weights,
    rng,
    clock,
    matchId,
    tickIntervalMs,
    stallThresholdTicks,
    onBallCommitted: (entry) => {
      wsHub.broadcast(entry);
      if (store instanceof PostgresStore && store.isWriter()) {
        console.log(JSON.stringify({ seq: entry.seq, committedAtMs: entry.committedAtMs, cycle: entry.matchCycle, innings: entry.credit.inningsNumber }));
      }
    },
    onIntegrityFailure: (discrepancy) => {
      console.error(`[krikbuzz-backend] HALTED: ${store instanceof PostgresStore ? 'database or replay failure' : discrepancy}`);
    },
  });

  // M4 wiring: predictions and the leaderboard only exist when the match store
  // is Postgres-backed. The reader pool is exposed through the `readers`
  // field of `PostgresStore` (Agent A's postgresStore.ts change makes it
  // public; until then a scoped type cast is used here).
  let m4: M4Backend | undefined;
  if (store instanceof PostgresStore) {
    const pool = (store as unknown as { readonly readers: M4TxHandle }).readers;
    m4 = {
      submitPrediction: (matchId, fanId, apiInnings, over, bucket) =>
        submitPrediction(pool, matchId, fanId, apiInnings, over, bucket),
      getCurrentPredictionState: (matchId, fanId) =>
        getCurrentPredictionState(pool, matchId, fanId),
      getLeaderboard: (matchId) => getLeaderboard(pool, matchId),
    };
  }

  const httpHandler = createHttpHandler({
    auth: options.auth ?? (options.authProvider && store instanceof PostgresStore
      ? { provider: options.authProvider, profiles: store.profiles, render: options.render === true }
      : undefined),
    frontendOrigin: options.frontendOrigin,
    store,
    validMatchIds,
    getHealth: () => simulator.getHealthStatus(),
    ...(m4 === undefined ? {} : { m4 }),
  });

  const server = createServer(httpHandler);
  server.on('upgrade', (req, socket, head) => {
    wsHub.handleUpgrade(req, socket, head);
  });

  try {
    simulator.start(autoSchedule);
    if (simulator.getHaltedReason()) throw new Error('Startup replay verification failed');
    await new Promise<void>((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(port, host, () => {
        server.removeListener('error', rejectListen);
        resolveListen();
      });
    });
  } catch (error) {
    simulator.stop();
    await wsHub.close();
    await store.close();
    throw error;
  }

  const address = server.address();
  const actualPort = typeof address === 'object' && address !== null ? address.port : port;
  const baseUrl = `http://${host}:${actualPort}`;
  const wsUrl = `ws://${host}:${actualPort}/ws`;

  let closing = false;
  const close = async (): Promise<void> => {
    if (closing) {
      return;
    }
    closing = true;
    simulator.stop();
    await simulator.drain().catch(() => undefined);
    await wsHub.close();
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
    });
    await store.close();
  };

  return {
    server,
    store,
    simulator,
    wsHub,
    port: actualPort,
    host,
    baseUrl,
    wsUrl,
    close,
  };
}

// Run as CLI server when invoked directly.
const isDirectEntry =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectEntry) {
  const port = Number.parseInt(process.env.PORT ?? String(DEFAULT_PORT), 10);
  const host = process.env.HOST ?? DEFAULT_HOST;
  const dataDir = process.env.DATA_DIR;
  const databaseUrl = process.env.DATABASE_URL;
  if ((process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') && !databaseUrl) {
    throw new Error('DATABASE_URL is required in production');
  }

  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, FRONTEND_ORIGIN } = process.env;
  const running = await createBackendServer({
    authProvider: SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
      ? supabaseAuth(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
      : undefined,
    frontendOrigin: FRONTEND_ORIGIN,
    render: process.env.RENDER === 'true',
    port: Number.isFinite(port) ? port : DEFAULT_PORT,
    host,
    dataDir,
    databaseUrl,
    databaseCa: process.env.DATABASE_CA_PEM,
  }).catch((error: unknown) => {
    if (!databaseUrl) throw error;
    const code = error instanceof Error && 'code' in error ? error.code : 'startup';
    throw new Error(`PostgreSQL startup failed (${code})`);
  });
  console.log(
    `[krikbuzz-backend] Listening on ${running.baseUrl} (WS ${running.wsUrl}, tick ${DEFAULT_TICK_INTERVAL_MS}ms)`,
  );

  const shutdown = async () => {
    await running.close().catch(() => console.error('Shutdown could not release the database lease'));
    process.exit(0);
  };
  process.once('SIGINT', () => {
    void shutdown();
  });
  process.once('SIGTERM', () => {
    void shutdown();
  });
}
