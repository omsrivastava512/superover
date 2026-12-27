import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { initialScoreboardState, scoreboardReducer } from '../src/reducer';
import { BallFeed, filterCurrentOverBalls } from '../src/components/BallFeed';
import {
  createLiveTransport,
  deriveSnapshotFromBalls,
  parseTransportConfig,
  toWebSocketBaseUrl,
} from '../src/live-transport';
import type { BallFrame, ScoreboardState } from '../src/types';

function makeBall(seq: number, overrides: Partial<BallFrame> = {}): BallFrame {
  return {
    type: 'ball',
    seq,
    deliveryType: 'legal',
    runsDelta: 1,
    wicketDelta: 0,
    label: '1 run',
    ...overrides,
  };
}

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readonly url: string;
  private readonly listeners = new Map<string, Set<(ev: unknown) => void>>();
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: (ev: unknown) => void): void {
    let set = this.listeners.get(type);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (ev: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string, event: unknown): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }

  close(): void {
    this.closed = true;
  }
}

afterEach(() => {
  FakeWebSocket.instances = [];
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

describe('live-transport helpers', () => {
  it('parses ?transport=live and ?api= flags and defaults to fixture mode', () => {
    expect(parseTransportConfig('')).toEqual({
      mode: 'fixture',
      apiBaseUrl: 'http://localhost:5198',
    });
    expect(parseTransportConfig('?scenario=snapshot-12')).toEqual({
      mode: 'fixture',
      apiBaseUrl: 'http://localhost:5198',
    });
    expect(parseTransportConfig('?transport=live&api=http://127.0.0.1:5198/')).toEqual({
      mode: 'live',
      apiBaseUrl: 'http://127.0.0.1:5198',
    });
    expect(toWebSocketBaseUrl('http://127.0.0.1:5198')).toBe('ws://127.0.0.1:5198');
    expect(toWebSocketBaseUrl('https://demo.example.com/')).toBe('wss://demo.example.com');
  });

  it('derives empty and current-innings snapshots across looped history', () => {
    expect(deriveSnapshotFromBalls('demo', [])).toEqual({
      matchId: 'demo',
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      lastSeq: 0,
      balls: [],
    });

    const balls: BallFrame[] = [
      makeBall(1, { overLabel: '0.1', runsDelta: 4, label: '4 runs' }),
      makeBall(2, { deliveryType: 'legal', wicketDelta: 1, runsDelta: 0, label: 'Wicket: bowled' }),
      // New innings starts with overLabel 0.0 (opening wide)
      makeBall(3, { overLabel: '0.0', deliveryType: 'wide', runsDelta: 1, label: 'Wide' }),
      makeBall(4, { deliveryType: 'legal', runsDelta: 6, label: '6 runs' }),
      makeBall(5, { deliveryType: 'no-ball', runsDelta: 2, label: 'No ball +1' }),
    ];

    const snap = deriveSnapshotFromBalls('demo', balls);
    expect(snap.lastSeq).toBe(5);
    expect(snap.runs).toBe(9); // 1 + 6 + 2 (current innings only)
    expect(snap.wickets).toBe(0);
    expect(snap.legalBalls).toBe(1);
    expect(snap.balls.map((b) => b.seq)).toEqual([3, 4, 5]);

    // Deduplicates duplicate seq entries instead of double-counting runs
    const dupSnap = deriveSnapshotFromBalls('demo', [
      makeBall(1, { overLabel: '0.1', runsDelta: 4, label: '4 runs' }),
      makeBall(1, { overLabel: '0.1', runsDelta: 4, label: '4 runs' }),
      makeBall(2, { runsDelta: 2, label: '2 runs' }),
    ]);
    expect(dupSnap.runs).toBe(6);
    expect(dupSnap.legalBalls).toBe(2);
    expect(dupSnap.balls).toHaveLength(2);
  });

  it('rejects malformed frames in fetchSnapshot instead of silently dropping them', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          balls: [
            makeBall(1, { overLabel: '0.1', runsDelta: 4, label: '4 runs' }),
            {
              type: 'ball',
              seq: 2,
              deliveryType: 'wide',
              runsDelta: 1,
              wicketDelta: 1,
              label: 'Wide',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const transport = createLiveTransport({
      apiBaseUrl: 'http://127.0.0.1:5198',
      fetchImpl: fetchMock,
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });
    await expect(transport.fetchSnapshot()).rejects.toThrow(/Invalid ball frame/i);
  });

  it('wires fetchSnapshot and connectSocket cleanly against the backend contract', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          balls: [makeBall(1, { overLabel: '0.1', runsDelta: 2, label: '2 runs' })],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const transport = createLiveTransport({
      apiBaseUrl: 'http://127.0.0.1:5198',
      matchId: 'demo',
      fetchImpl: fetchMock,
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    });

    const snapshot = await transport.fetchSnapshot();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:5198/api/matches/demo/balls?since=0',
    );
    expect(snapshot.lastSeq).toBe(1);
    expect(snapshot.runs).toBe(2);

    const onOpen = vi.fn();
    const onBall = vi.fn();
    const onClose = vi.fn();
    const conn = transport.connectSocket({ matchId: 'demo', since: 1 }, { onOpen, onBall, onClose });

    const ws = FakeWebSocket.instances[0]!;
    expect(ws.url).toBe('ws://127.0.0.1:5198/ws?matchId=demo&since=1');

    ws.emit('open', {});
    expect(onOpen).toHaveBeenCalledTimes(1);

    const liveFrame = makeBall(2, { runsDelta: 4, label: '4 runs' });
    ws.emit('message', { data: JSON.stringify(liveFrame) });
    expect(onBall).toHaveBeenCalledWith(liveFrame);

    conn.close();
    expect(ws.closed).toBe(true);
    ws.emit('close', { reason: 'after close' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Production live commentary and cue gating', () => {
  it('hides scripted fixture commentary and hard-coded next-over cue on /', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          balls: [
            makeBall(1, { overLabel: '0.1', runsDelta: 4, label: '4 runs' }),
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    render(<App route={{ route: 'production', isDemo: false }} />);

    expect(await screen.findByTestId('score-value')).toHaveTextContent('4/0');
    expect(screen.queryByTestId('latest-commentary')).toBeNull();
    expect(screen.queryByTestId('inline-commentary-1')).toBeNull();
    expect(screen.queryByText(/prediction open/i)).toBeNull();
    expect(document.querySelector('.nav-signal')).toBeNull();
    expect(screen.queryByText('Commit Next Ball')).toBeNull();

    vi.unstubAllGlobals();
  });

  it('filters to the current over and derives O.B labels when overLabel is omitted after ball 1 (DLOG-011)', () => {
    const balls: BallFrame[] = [
      makeBall(1, { overLabel: '0.0', deliveryType: 'wide', runsDelta: 1, label: 'Wide' }),
      makeBall(2, { runsDelta: 4, label: '4 runs' }),
      makeBall(3, { deliveryType: 'no-ball', runsDelta: 2, label: 'No ball +1' }),
      makeBall(4, { runsDelta: 0, label: 'Dot' }),
      makeBall(5, { runsDelta: 1, label: '1 run' }),
      makeBall(6, { runsDelta: 2, label: '2 runs' }),
      makeBall(7, { runsDelta: 1, label: '1 run' }),
      makeBall(8, { runsDelta: 0, label: 'Dot' }),
      // Over 2: only first ball carries overLabel
      makeBall(9, { overLabel: '1.1', runsDelta: 2, label: '2 runs' }),
      makeBall(10, { deliveryType: 'wide', runsDelta: 1, label: 'Wide' }),
      makeBall(11, { runsDelta: 4, label: '4 runs' }),
    ];

    expect(filterCurrentOverBalls(balls).map((b) => b.seq)).toEqual([9, 10, 11]);

    const state: ScoreboardState = {
      loadStatus: 'ready',
      connectionStatus: 'connected',
      hasSnapshot: true,
      matchId: 'demo',
      innings: 1,
      runs: 18,
      wickets: 0,
      legalBalls: 8,
      lastAppliedCursor: 11,
      pendingFrames: {},
      balls,
      errorMessage: null,
    };

    const { container } = render(<BallFeed state={state} disableCommentary={true} />);
    expect(screen.getByRole('heading', { name: 'Over 2' })).toBeInTheDocument();
    expect(container.querySelector('.latest__over')).toHaveTextContent('O.B 1.2');
    const rowOvers = Array.from(container.querySelectorAll('.delivery__over')).map((el) =>
      el.textContent?.trim(),
    );
    expect(rowOvers).toEqual(['1.1', '1.1 WD', '1.2']);
    expect(container.textContent).not.toMatch(/\bO\.B\s*$/m);
    expect(Array.from(container.querySelectorAll('li')).map((el) => el.getAttribute('data-seq'))).toEqual([
      '9',
      '10',
      '11',
    ]);
  });
});

describe('bounded live over history', () => {
  const frames = [
    makeBall(1, { overLabel: '0.1' }),
    makeBall(2),
    ...Array.from({ length: 24 }, (_, i) =>
      makeBall(i + 3, { deliveryType: i % 2 === 0 ? 'wide' : 'no-ball' }),
    ),
    makeBall(27),
  ];

  it('preserves the over anchor when loading a truncated live snapshot', () => {
    const snapshot = deriveSnapshotFromBalls('demo', frames);
    expect(snapshot.balls).toHaveLength(20);
    expect(snapshot.balls[0]?.overLabel).toBe('0.2 NB');
    const state = scoreboardReducer(initialScoreboardState(), { type: 'SNAPSHOT_LOADED', snapshot });
    const { container } = render(<BallFeed state={state} disableCommentary />);
    expect(screen.getByRole('heading', { name: 'Over 1' })).toBeInTheDocument();
    expect(container.querySelector('.latest__over')).toHaveTextContent('O.B 0.3');
  });

  it('preserves context through repeated trims and a buffered delivery drain', () => {
    let state = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: deriveSnapshotFromBalls('demo', frames.slice(0, 2)),
    });
    for (const frame of frames.slice(2, -2)) {
      state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame });
    }
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: frames[26]! });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: frames[25]! });
    expect(state.balls).toHaveLength(20);
    expect(state.balls[0]?.overLabel).toBe('0.2 NB');
    expect(state.lastAppliedCursor).toBe(27);
    expect(state.legalBalls).toBe(3);
    const { container } = render(<BallFeed state={state} disableCommentary />);
    expect(container.querySelector('.latest__over')).toHaveTextContent('O.B 0.3');
  });

  it('does not invent an anchor for unlabeled history', () => {
    const snapshot = deriveSnapshotFromBalls('demo', Array.from({ length: 25 }, (_, i) => makeBall(i + 1)));
    expect(snapshot.balls).toHaveLength(20);
    expect(snapshot.balls[0]?.overLabel).toBeUndefined();
  });
});
