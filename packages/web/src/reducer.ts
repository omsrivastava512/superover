import { retainBallHistory } from './ball-history';
import type {
  BallFrame,
  BallRow,
  DeliveryType,
  MatchSnapshot,
  ScoreboardAction,
  ScoreboardState,
} from './types';

const MAX_BALL_ROWS = 20;

function isValidDeliveryType(value: unknown): value is DeliveryType {
  return value === 'legal' || value === 'wide' || value === 'no-ball';
}

function isValidBallRow(row: unknown, lastSeq: number): row is BallRow {
  if (typeof row !== 'object' || row === null) {
    return false;
  }
  const candidate = row as Partial<BallRow>;
  if (typeof candidate.seq !== 'number' || !Number.isInteger(candidate.seq)) {
    return false;
  }
  if (candidate.seq < 1 || candidate.seq > lastSeq) {
    return false;
  }
  if (!isValidDeliveryType(candidate.deliveryType)) {
    return false;
  }
  if (
    typeof candidate.runsDelta !== 'number' ||
    !Number.isInteger(candidate.runsDelta) ||
    candidate.runsDelta < 0
  ) {
    return false;
  }
  if (candidate.wicketDelta !== 0 && candidate.wicketDelta !== 1) {
    return false;
  }
  if (candidate.deliveryType !== 'legal' && candidate.wicketDelta !== 0) {
    return false;
  }
  if (typeof candidate.label !== 'string') {
    return false;
  }
  if (candidate.overLabel !== undefined && typeof candidate.overLabel !== 'string') {
    return false;
  }
  return true;
}

function cloneBallRow(row: BallRow): BallRow {
  if (row.overLabel !== undefined) {
    return {
      seq: row.seq,
      deliveryType: row.deliveryType,
      runsDelta: row.runsDelta,
      wicketDelta: row.wicketDelta,
      label: row.label,
      overLabel: row.overLabel,
    };
  }
  return {
    seq: row.seq,
    deliveryType: row.deliveryType,
    runsDelta: row.runsDelta,
    wicketDelta: row.wicketDelta,
    label: row.label,
  };
}

function isValidBallFrame(frame: unknown): frame is BallFrame {
  if (typeof frame !== 'object' || frame === null) {
    return false;
  }
  const candidate = frame as Partial<BallFrame>;
  if (candidate.type !== 'ball') {
    return false;
  }
  if (typeof candidate.seq !== 'number' || !Number.isInteger(candidate.seq) || candidate.seq < 1) {
    return false;
  }
  if (!isValidDeliveryType(candidate.deliveryType)) {
    return false;
  }
  if (
    typeof candidate.runsDelta !== 'number' ||
    !Number.isInteger(candidate.runsDelta) ||
    candidate.runsDelta < 0
  ) {
    return false;
  }
  if (candidate.wicketDelta !== 0 && candidate.wicketDelta !== 1) {
    return false;
  }
  if (candidate.deliveryType !== 'legal' && candidate.wicketDelta !== 0) {
    return false;
  }
  if (typeof candidate.label !== 'string') {
    return false;
  }
  if (candidate.overLabel !== undefined && typeof candidate.overLabel !== 'string') {
    return false;
  }
  return true;
}

function cloneBallFrame(frame: BallFrame): BallFrame {
  if (frame.overLabel !== undefined) {
    return {
      type: 'ball',
      seq: frame.seq,
      deliveryType: frame.deliveryType,
      runsDelta: frame.runsDelta,
      wicketDelta: frame.wicketDelta,
      label: frame.label,
      overLabel: frame.overLabel,
    };
  }
  return {
    type: 'ball',
    seq: frame.seq,
    deliveryType: frame.deliveryType,
    runsDelta: frame.runsDelta,
    wicketDelta: frame.wicketDelta,
    label: frame.label,
  };
}

function frameToBallRow(frame: BallFrame): BallRow {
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

function isValidSnapshot(snapshot: unknown): snapshot is MatchSnapshot {
  if (typeof snapshot !== 'object' || snapshot === null) {
    return false;
  }
  const candidate = snapshot as Partial<MatchSnapshot>;
  if (typeof candidate.matchId !== 'string' || candidate.matchId.trim().length === 0) {
    return false;
  }
  if (
    typeof candidate.innings !== 'number' ||
    !Number.isInteger(candidate.innings) ||
    candidate.innings < 1
  ) {
    return false;
  }
  if (
    typeof candidate.runs !== 'number' ||
    !Number.isInteger(candidate.runs) ||
    candidate.runs < 0
  ) {
    return false;
  }
  if (
    typeof candidate.wickets !== 'number' ||
    !Number.isInteger(candidate.wickets) ||
    candidate.wickets < 0 ||
    candidate.wickets > 10
  ) {
    return false;
  }
  if (
    typeof candidate.legalBalls !== 'number' ||
    !Number.isInteger(candidate.legalBalls) ||
    candidate.legalBalls < 0
  ) {
    return false;
  }
  if (
    typeof candidate.lastSeq !== 'number' ||
    !Number.isInteger(candidate.lastSeq) ||
    candidate.lastSeq < 0
  ) {
    return false;
  }
  if (!Array.isArray(candidate.balls)) {
    return false;
  }
  if (
    candidate.lastSeq === 0 &&
    (candidate.runs !== 0 ||
      candidate.wickets !== 0 ||
      candidate.legalBalls !== 0 ||
      candidate.balls.length !== 0)
  ) {
    return false;
  }
  return true;
}

export function formatOvers(legalBalls: number): string {
  if (!Number.isFinite(legalBalls) || legalBalls < 0) {
    return '0.0';
  }
  const wholeBalls = Math.floor(legalBalls);
  return `${Math.floor(wholeBalls / 6)}.${wholeBalls % 6}`;
}

export function computeRunRate(runs: number, legalBalls: number): number | null {
  if (!Number.isFinite(runs) || !Number.isFinite(legalBalls) || legalBalls <= 0) {
    return null;
  }
  return runs / (legalBalls / 6);
}

export function formatRunRate(runs: number, legalBalls: number): string {
  const rate = computeRunRate(runs, legalBalls);
  if (rate === null) {
    return 'Unavailable';
  }
  return rate.toFixed(2);
}

export function initialScoreboardState(): ScoreboardState {
  return {
    loadStatus: 'loading',
    connectionStatus: 'disconnected',
    hasSnapshot: false,
    matchId: null,
    innings: null,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    lastAppliedCursor: 0,
    pendingFrames: {},
    balls: [],
    errorMessage: null,
  };
}

export function scoreboardReducer(
  state: ScoreboardState,
  action: ScoreboardAction,
): ScoreboardState {
  switch (action.type) {
    case 'SNAPSHOT_REQUESTED': {
      if (state.hasSnapshot) {
        return state;
      }
      return {
        ...state,
        loadStatus: 'loading',
        errorMessage: null,
      };
    }

    case 'SNAPSHOT_FAILED': {
      if (state.hasSnapshot) {
        return state;
      }
      return {
        ...state,
        loadStatus: 'error',
        connectionStatus: 'disconnected',
        errorMessage: action.message,
      };
    }

    case 'SNAPSHOT_LOADED': {
      const { snapshot } = action;
      if (!isValidSnapshot(snapshot)) {
        if (state.hasSnapshot) {
          return state;
        }
        return {
          ...state,
          loadStatus: 'error',
          connectionStatus: 'disconnected',
          errorMessage: 'Invalid match snapshot',
        };
      }

      const bySeq = new Map<number, BallRow>();
      for (const rawRow of snapshot.balls) {
        if (isValidBallRow(rawRow, snapshot.lastSeq) && !bySeq.has(rawRow.seq)) {
          bySeq.set(rawRow.seq, cloneBallRow(rawRow));
        }
      }

      const normalizedBalls = retainBallHistory(
        Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq),
        MAX_BALL_ROWS,
      );

      return {
        ...state,
        loadStatus: 'ready',
        hasSnapshot: true,
        matchId: snapshot.matchId,
        innings: snapshot.innings,
        runs: snapshot.runs,
        wickets: snapshot.wickets,
        legalBalls: snapshot.legalBalls,
        lastAppliedCursor: snapshot.lastSeq,
        pendingFrames: {},
        balls: normalizedBalls,
        errorMessage: null,
      };
    }

    case 'BALL_RECEIVED': {
      if (!state.hasSnapshot) {
        return state;
      }
      const { frame } = action;
      if (!isValidBallFrame(frame)) {
        return state;
      }
      if (state.wickets + frame.wicketDelta > 10) {
        return state;
      }
      if (frame.seq <= state.lastAppliedCursor) {
        return state;
      }

      if (frame.seq > state.lastAppliedCursor + 1) {
        if (Object.prototype.hasOwnProperty.call(state.pendingFrames, frame.seq)) {
          return state;
        }
        return {
          ...state,
          pendingFrames: {
            ...state.pendingFrames,
            [frame.seq]: cloneBallFrame(frame),
          },
        };
      }

      // Contiguous frame: frame.seq === state.lastAppliedCursor + 1
      let runs = state.runs + frame.runsDelta;
      let wickets = state.wickets + frame.wicketDelta;
      let legalBalls = state.legalBalls + (frame.deliveryType === 'legal' ? 1 : 0);
      let cursor = frame.seq;
      const appliedRows: BallRow[] = [frameToBallRow(frame)];
      const nextPending: Record<number, BallFrame> = { ...state.pendingFrames };

      while (true) {
        const nextSeq = cursor + 1;
        const buffered = nextPending[nextSeq];
        if (buffered === undefined) {
          break;
        }
        delete nextPending[nextSeq];
        if (wickets + buffered.wicketDelta > 10) {
          break;
        }
        runs += buffered.runsDelta;
        wickets += buffered.wicketDelta;
        legalBalls += buffered.deliveryType === 'legal' ? 1 : 0;
        cursor = buffered.seq;
        appliedRows.push(frameToBallRow(buffered));
      }

      return {
        ...state,
        runs,
        wickets,
        legalBalls,
        lastAppliedCursor: cursor,
        pendingFrames: nextPending,
        balls: retainBallHistory([...state.balls, ...appliedRows], MAX_BALL_ROWS),
      };
    }

    case 'CONNECTION_STATUS_CHANGED': {
      if (state.connectionStatus === action.status) {
        return state;
      }
      return {
        ...state,
        connectionStatus: action.status,
      };
    }
  }
}
