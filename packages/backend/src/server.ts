import { createServer, type Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { freshRng, loadCalibratedWeights, type OutcomeWeights, type RngSource } from './domain.js';
import { createHttpHandler } from './httpApp.js';
import {
  DEFAULT_MATCH_ID,
  DEFAULT_STALL_THRESHOLD_TICKS,
  DEFAULT_TICK_INTERVAL_MS,
  MatchSimulator,
} from './simulator.js';
import { JsonFileStore } from './store.js';
import type { Clock } from './types.js';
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
  readonly dataDir?: string | undefined;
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

export interface RunningBackendServer {
  readonly server: Server;
  readonly store: JsonFileStore;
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

export async function createBackendServer(
  options: BackendServerOptions = {},
): Promise<RunningBackendServer> {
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
  const store = new JsonFileStore(dataDir);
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
    },
    onIntegrityFailure: (discrepancy) => {
      console.error(`[krikbuzz-backend] HALTED: ${discrepancy}`);
    },
  });

  const httpHandler = createHttpHandler({
    store,
    validMatchIds,
    getHealth: () => simulator.getHealthStatus(),
  });

  const server = createServer(httpHandler);
  server.on('upgrade', (req, socket, head) => {
    wsHub.handleUpgrade(req, socket, head);
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host, () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  simulator.start(autoSchedule);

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
    await wsHub.close();
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
    });
    store.close();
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

  const running = await createBackendServer({
    port: Number.isFinite(port) ? port : DEFAULT_PORT,
    host,
    dataDir,
  });
  console.log(
    `[krikbuzz-backend] Listening on ${running.baseUrl} (WS ${running.wsUrl}, tick ${DEFAULT_TICK_INTERVAL_MS}ms)`,
  );

  const shutdown = async () => {
    await running.close();
    process.exit(0);
  };
  process.once('SIGINT', () => {
    void shutdown();
  });
  process.once('SIGTERM', () => {
    void shutdown();
  });
}
