export type DeliveryType = 'legal' | 'wide' | 'no-ball';

export type LoadStatus = 'loading' | 'ready' | 'error';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export type ScenarioName =
  | 'loading'
  | 'empty'
  | 'snapshot-12'
  | 'reconnecting'
  | 'connected'
  | 'error'
  | 'live';

export interface BallRow {
  readonly seq: number;
  readonly deliveryType: DeliveryType;
  readonly runsDelta: number;
  readonly batRuns?: number;
  readonly wicketDelta: 0 | 1;
  readonly label: string;
  readonly overLabel?: string;
}

export interface BallFrame {
  readonly type: 'ball';
  readonly inningsNumber?: number;
  readonly seq: number;
  readonly deliveryType: DeliveryType;
  readonly runsDelta: number;
  readonly wicketDelta: 0 | 1;
  readonly label: string;
  readonly overLabel?: string;
}

export interface MatchSnapshot {
  readonly matchId: string;
  readonly innings: number;
  readonly target?: number | undefined;
  readonly runs: number;
  readonly wickets: number;
  readonly legalBalls: number;
  readonly lastSeq: number;
  readonly balls: readonly BallRow[];
  readonly previousInningsBalls?: readonly BallRow[];
  readonly chatBalls?: readonly BallRow[];
}

export interface ScoreboardState {
  readonly loadStatus: LoadStatus;
  readonly connectionStatus: ConnectionStatus;
  readonly hasSnapshot: boolean;
  readonly matchId: string | null;
  readonly innings: number | null;
  readonly target?: number | undefined;
  readonly runs: number;
  readonly wickets: number;
  readonly legalBalls: number;
  readonly lastAppliedCursor: number;
  readonly pendingFrames: Readonly<Record<number, BallFrame>>;
  readonly balls: readonly BallRow[];
  readonly previousInningsBalls?: readonly BallRow[];
  readonly chatBalls?: readonly BallRow[];
  readonly errorMessage: string | null;
}

export type ScoreboardAction =
  | { readonly type: 'SNAPSHOT_REQUESTED' }
  | { readonly type: 'SNAPSHOT_LOADED'; readonly snapshot: MatchSnapshot }
  | { readonly type: 'SNAPSHOT_FAILED'; readonly message: string }
  | { readonly type: 'BALL_RECEIVED'; readonly frame: BallFrame }
  | { readonly type: 'CONNECTION_STATUS_CHANGED'; readonly status: ConnectionStatus };

export interface Clock {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export type Rng = () => number;

export interface OnlineEvents {
  subscribe(onOnline: () => void): () => void;
}

export interface SocketHandlers {
  onOpen(): void;
  onBall(frame: BallFrame): void;
  onClose(reason?: string): void;
  onError?(): void;
}

export interface SocketConnection {
  close(): void;
}

export interface MatchTransport {
  fetchSnapshot(): Promise<MatchSnapshot>;
  connectSocket(
    params: { readonly matchId: string; readonly since: number },
    handlers: SocketHandlers,
  ): SocketConnection;
}
