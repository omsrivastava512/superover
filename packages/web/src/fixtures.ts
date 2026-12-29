import { initialScoreboardState, scoreboardReducer } from './reducer';
import type {
  BallFrame,
  BallRow,
  MatchSnapshot,
  MatchTransport,
  ScenarioName,
  ScoreboardState,
  SocketConnection,
  SocketHandlers,
} from './types';

export const SNAPSHOT_EMPTY: MatchSnapshot = {
  matchId: 'demo',
  innings: 1,
  runs: 0,
  wickets: 0,
  legalBalls: 0,
  lastSeq: 0,
  balls: [],
};

const SEQ_1_TO_12_BALLS: readonly BallRow[] = [
  { seq: 1, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '0.1' },
  { seq: 2, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: '1 run', overLabel: '0.2' },
  { seq: 3, deliveryType: 'wide', runsDelta: 1, wicketDelta: 0, label: 'Wide', overLabel: '0.2 WD' },
  { seq: 4, deliveryType: 'legal', runsDelta: 4, wicketDelta: 0, label: '4 runs', overLabel: '0.3' },
  { seq: 5, deliveryType: 'legal', runsDelta: 0, wicketDelta: 1, label: 'Wicket', overLabel: '0.4' },
  { seq: 6, deliveryType: 'no-ball', runsDelta: 1, wicketDelta: 0, label: 'No ball', overLabel: '0.4 NB' },
  { seq: 7, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '0.5' },
  { seq: 8, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: '1 run', overLabel: '0.6' },
  { seq: 9, deliveryType: 'wide', runsDelta: 1, wicketDelta: 0, label: 'Wide', overLabel: '1.0 WD' },
  { seq: 10, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '1.1' },
  { seq: 11, deliveryType: 'no-ball', runsDelta: 1, wicketDelta: 0, label: 'No ball', overLabel: '1.1 NB' },
  { seq: 12, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '1.2' },
];

export const SNAPSHOT_SEQ_12: MatchSnapshot = {
  matchId: 'demo',
  innings: 1,
  runs: 10,
  wickets: 1,
  legalBalls: 8,
  lastSeq: 12,
  balls: SEQ_1_TO_12_BALLS,
};

export const BALL_13_WIDE: BallFrame = {
  type: 'ball',
  seq: 13,
  deliveryType: 'wide',
  runsDelta: 1,
  wicketDelta: 0,
  label: 'Wide',
  overLabel: '1.2 WD',
};

export const BALL_14: BallFrame = {
  type: 'ball',
  seq: 14,
  deliveryType: 'legal',
  runsDelta: 2,
  wicketDelta: 0,
  label: '2 runs',
  overLabel: '1.3',
};

export const BALL_15: BallFrame = {
  type: 'ball',
  seq: 15,
  deliveryType: 'legal',
  runsDelta: 4,
  wicketDelta: 0,
  label: '4 runs',
  overLabel: '1.4',
};

export const BALL_16: BallFrame = {
  type: 'ball',
  seq: 16,
  deliveryType: 'legal',
  runsDelta: 1,
  wicketDelta: 0,
  label: '1 run',
  overLabel: '1.5',
};

// Extend the existing timeline through Over 5 so the demo can settle a pick.
const PREDICTION_DEMO_FRAMES: readonly BallFrame[] = [
  { type: 'ball', seq: 17, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '1.6' },
  { type: 'ball', seq: 18, deliveryType: 'wide', runsDelta: 1, wicketDelta: 0, label: 'Wide', overLabel: '2.0 WD' },
  { type: 'ball', seq: 19, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: '1 run', overLabel: '2.1' },
  { type: 'ball', seq: 20, deliveryType: 'legal', runsDelta: 4, wicketDelta: 0, label: '4 runs', overLabel: '2.2' },
  { type: 'ball', seq: 21, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '2.3' },
  { type: 'ball', seq: 22, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: '1 run', overLabel: '2.4' },
  { type: 'ball', seq: 23, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot', overLabel: '2.5' },
  { type: 'ball', seq: 24, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: '1 run', overLabel: '2.6' },
  ...[3, 4].flatMap((over) =>
    [0, 1, 0, over === 4 ? 6 : 4, 1, 0].map((runsDelta, index): BallFrame => ({
      type: 'ball',
      seq: 25 + (over - 3) * 6 + index,
      deliveryType: 'legal',
      wicketDelta: 0,
      runsDelta,
      label: runsDelta === 0 ? 'Dot' : runsDelta === 1 ? '1 run' : runsDelta + ' runs',
      overLabel: `${over}.${index + 1}`,
    })),
  ),
];

const DEMO_LIVE_FRAMES: readonly BallFrame[] = [
  BALL_13_WIDE,
  BALL_14,
  BALL_15,
  BALL_16,
  ...PREDICTION_DEMO_FRAMES,
];

export interface DemoDelivery extends BallRow {
  readonly innings: number;
  readonly over: number;
}

const CHASE_START: MatchSnapshot = {
  ...SNAPSHOT_EMPTY,
  innings: 2,
  lastSeq: 36,
  previousInningsBalls: [...SEQ_1_TO_12_BALLS, ...DEMO_LIVE_FRAMES],
};

const CHASE_FRAMES: readonly BallFrame[] = [1, 0, 4, 1, 0, 6, 2, 4, 1, 0, 6, 4, 1, 0, 6, 6].map(
  (runsDelta, index) => ({
    type: 'ball',
    seq: CHASE_START.lastSeq + index + 1,
    deliveryType: 'legal',
    wicketDelta: 0,
    runsDelta,
    overLabel: Math.floor(index / 6) + '.' + (index % 6 + 1),
    label: runsDelta === 0 ? 'Dot' : runsDelta === 1 ? '1 run' : runsDelta + ' runs',
  }),
);

const DEMO_DELIVERIES: readonly DemoDelivery[] = [...SEQ_1_TO_12_BALLS, ...DEMO_LIVE_FRAMES, ...CHASE_FRAMES].map((ball) => ({
  ...ball,
  innings: ball.seq > CHASE_START.lastSeq ? 2 : 1,
  over: Number.parseInt(ball.overLabel!, 10) + 1,
}));

export const DEMO_INNINGS_END = [CHASE_START.lastSeq, CHASE_FRAMES.at(-1)!.seq] as const;
export const DEMO_CHASE_TARGET = DEMO_DELIVERIES.filter((ball) => ball.innings === 1)
  .reduce((runs, ball) => runs + ball.runsDelta, 1);

export function getDemoDeliveries(cursor: number): readonly DemoDelivery[] {
  return DEMO_DELIVERIES.filter((ball) => ball.seq <= cursor);
}

const VALID_SCENARIOS: ReadonlySet<ScenarioName> = new Set<ScenarioName>([
  'loading',
  'empty',
  'snapshot-12',
  'reconnecting',
  'connected',
  'error',
  'live',
]);

export function parseScenario(search: string): ScenarioName {
  const normalized = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalized);
  const raw = params.get('scenario');
  if (raw !== null && VALID_SCENARIOS.has(raw as ScenarioName)) {
    return raw as ScenarioName;
  }
  return 'live';
}

export function createScenarioState(scenario: ScenarioName): ScoreboardState {
  let state = initialScoreboardState();

  switch (scenario) {
    case 'loading':
    case 'live':
      return state;

    case 'error':
      return scoreboardReducer(state, {
        type: 'SNAPSHOT_FAILED',
        message: 'Unable to load match snapshot.',
      });

    case 'empty':
      state = scoreboardReducer(state, {
        type: 'SNAPSHOT_LOADED',
        snapshot: SNAPSHOT_EMPTY,
      });
      return scoreboardReducer(state, {
        type: 'CONNECTION_STATUS_CHANGED',
        status: 'connected',
      });

    case 'snapshot-12':
      state = scoreboardReducer(state, {
        type: 'SNAPSHOT_LOADED',
        snapshot: SNAPSHOT_SEQ_12,
      });
      return scoreboardReducer(state, {
        type: 'CONNECTION_STATUS_CHANGED',
        status: 'connected',
      });

    case 'reconnecting':
      state = scoreboardReducer(state, {
        type: 'SNAPSHOT_LOADED',
        snapshot: SNAPSHOT_SEQ_12,
      });
      state = scoreboardReducer(state, {
        type: 'BALL_RECEIVED',
        frame: BALL_13_WIDE,
      });
      return scoreboardReducer(state, {
        type: 'CONNECTION_STATUS_CHANGED',
        status: 'reconnecting',
      });

    case 'connected':
      state = scoreboardReducer(state, {
        type: 'SNAPSHOT_LOADED',
        snapshot: SNAPSHOT_SEQ_12,
      });
      for (const frame of [BALL_13_WIDE, BALL_14, BALL_15, BALL_16]) {
        state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame });
      }
      return scoreboardReducer(state, {
        type: 'CONNECTION_STATUS_CHANGED',
        status: 'connected',
      });
  }
}

export type TimelineClientId = 'A' | 'B';

export interface RecordedConnection {
  readonly matchId: string;
  readonly since: number;
}

export interface TimelineFixture {
  readonly clientA: MatchTransport;
  readonly clientB: MatchTransport;
  commitBall(frame: BallFrame): void;
  disconnectClient(client: TimelineClientId, reason?: string): void;
  errorClient(client: TimelineClientId): void;
  injectFrame(client: TimelineClientId, frame: BallFrame): void;
  setSnapshot(client: TimelineClientId, snapshot: MatchSnapshot): void;
  setSnapshotFailure(client: TimelineClientId, message: string | null): void;
  setAutoOpen(autoOpen: boolean): void;
  openPendingSocket(client: TimelineClientId): void;
  setAutoReplayOnConnect(autoReplay: boolean): void;
  getRecordedConnections(client: TimelineClientId): readonly RecordedConnection[];
  isSocketOpen(client: TimelineClientId): boolean;
  reset(): void;
}

interface ClientSlot {
  snapshot: MatchSnapshot;
  snapshotError: string | null;
  recordedConnections: RecordedConnection[];
  activeHandlers: SocketHandlers | null;
  activeSince: number;
  isOpen: boolean;
  closed: boolean;
}

function createInitialSlot(): ClientSlot {
  return {
    snapshot: SNAPSHOT_SEQ_12,
    snapshotError: null,
    recordedConnections: [],
    activeHandlers: null,
    activeSince: 0,
    isOpen: false,
    closed: false,
  };
}

export function createTimelineFixture(): TimelineFixture {
  let committedFrames: BallFrame[] = [];
  let autoOpen = true;
  let autoReplayOnConnect = true;

  const slots: Record<TimelineClientId, ClientSlot> = {
    A: createInitialSlot(),
    B: createInitialSlot(),
  };

  function replayPendingForSlot(slot: ClientSlot): void {
    if (!autoReplayOnConnect || !slot.isOpen || slot.closed || slot.activeHandlers === null) {
      return;
    }
    const framesToReplay = committedFrames
      .filter((frame) => frame.seq > slot.activeSince)
      .sort((a, b) => a.seq - b.seq);
    for (const frame of framesToReplay) {
      if (!slot.isOpen || slot.closed || slot.activeHandlers === null) {
        break;
      }
      slot.activeHandlers.onBall(frame);
    }
  }

  function createClientTransport(client: TimelineClientId): MatchTransport {
    return {
      fetchSnapshot() {
        const slot = slots[client];
        if (slot.snapshotError !== null) {
          return Promise.reject(new Error(slot.snapshotError));
        }
        return Promise.resolve(slot.snapshot);
      },

      connectSocket(params, handlers): SocketConnection {
        const slot = slots[client];
        slot.recordedConnections.push({ matchId: params.matchId, since: params.since });
        slot.activeHandlers = handlers;
        slot.activeSince = params.since;
        slot.isOpen = false;
        slot.closed = false;

        const connection: SocketConnection = {
          close() {
            if (slot.activeHandlers === handlers) {
              slot.isOpen = false;
              slot.closed = true;
              slot.activeHandlers = null;
            }
          },
        };

        if (autoOpen) {
          slot.isOpen = true;
          handlers.onOpen();
          replayPendingForSlot(slot);
        }

        return connection;
      },
    };
  }

  return {
    clientA: createClientTransport('A'),
    clientB: createClientTransport('B'),

    commitBall(frame) {
      committedFrames.push(frame);
      for (const client of ['A', 'B'] as const) {
        const slot = slots[client];
        if (slot.isOpen && !slot.closed && slot.activeHandlers !== null) {
          slot.activeHandlers.onBall(frame);
        }
      }
    },

    disconnectClient(client, reason) {
      const slot = slots[client];
      const handlers = slot.activeHandlers;
      if (handlers === null || slot.closed) {
        return;
      }
      slot.isOpen = false;
      slot.closed = true;
      slot.activeHandlers = null;
      handlers.onClose(reason);
    },

    errorClient(client) {
      const slot = slots[client];
      const handlers = slot.activeHandlers;
      if (handlers === null || slot.closed) {
        return;
      }
      slot.isOpen = false;
      slot.closed = true;
      slot.activeHandlers = null;
      if (handlers.onError !== undefined) {
        handlers.onError();
      } else {
        handlers.onClose('socket error');
      }
    },

    injectFrame(client, frame) {
      const slot = slots[client];
      if (slot.isOpen && !slot.closed && slot.activeHandlers !== null) {
        slot.activeHandlers.onBall(frame);
      }
    },

    setSnapshot(client, snapshot) {
      slots[client].snapshot = snapshot;
    },

    setSnapshotFailure(client, message) {
      slots[client].snapshotError = message;
    },

    setAutoOpen(value) {
      autoOpen = value;
    },

    openPendingSocket(client) {
      const slot = slots[client];
      if (slot.activeHandlers === null || slot.closed || slot.isOpen) {
        return;
      }
      slot.isOpen = true;
      slot.activeHandlers.onOpen();
      replayPendingForSlot(slot);
    },

    setAutoReplayOnConnect(value) {
      autoReplayOnConnect = value;
    },

    getRecordedConnections(client) {
      return [...slots[client].recordedConnections];
    },

    isSocketOpen(client) {
      return slots[client].isOpen && !slots[client].closed;
    },

    reset() {
      committedFrames = [];
      slots.A = createInitialSlot();
      slots.B = createInitialSlot();
    },
  };
}

export interface DemoTransports {
  readonly transport: MatchTransport;
  readonly fixture: TimelineFixture;
  readonly scriptedFrames: readonly BallFrame[];
  stepNext(): BallFrame | null;
  disconnect(): void;
  injectDuplicate14(): boolean;
  reset(): void;
}

export function createDemoTransports(chase = false): DemoTransports {
  const fixture = createTimelineFixture();
  if (chase) fixture.setSnapshot('B', CHASE_START);
  const scriptedFrames = chase ? CHASE_FRAMES : DEMO_LIVE_FRAMES;
  let stepIndex = 0;

  return {
    transport: fixture.clientB,
    fixture,
    scriptedFrames,

    stepNext() {
      const nextFrame = scriptedFrames[stepIndex];
      if (nextFrame === undefined) {
        return null;
      }
      stepIndex += 1;
      fixture.commitBall(nextFrame);
      return nextFrame;
    },

    disconnect() {
      fixture.disconnectClient('B', 'demo disconnect');
    },

    injectDuplicate14() {
      if (!fixture.isSocketOpen('B')) {
        return false;
      }
      fixture.injectFrame('B', BALL_14);
      return true;
    },

    reset() {
      stepIndex = 0;
      fixture.reset();
      if (chase) fixture.setSnapshot('B', CHASE_START);
    },
  };
}
