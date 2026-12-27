import { describe, expect, it } from 'vitest';
import {
  BALL_13_WIDE,
  BALL_14,
  BALL_15,
  BALL_16,
  SNAPSHOT_EMPTY,
  SNAPSHOT_SEQ_12,
} from '../src/fixtures';
import {
  computeRunRate,
  formatOvers,
  formatRunRate,
  initialScoreboardState,
  scoreboardReducer,
} from '../src/reducer';
import type { BallFrame, BallRow, MatchSnapshot, ScoreboardState } from '../src/types';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const prop of Object.values(value as Record<string, unknown>)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function makeLegalFrame(seq: number, runsDelta = 1, label = '1 run'): BallFrame {
  return {
    type: 'ball',
    seq,
    deliveryType: 'legal',
    runsDelta,
    wicketDelta: 0,
    label,
  };
}

describe('pure scoring derivations', () => {
  it('formats overs as O.B across ball boundaries', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(8)).toBe('1.2');
    expect(formatOvers(30)).toBe('5.0');
  });

  it('computes run rate from true legal-ball fraction rather than decimal overs (S04)', () => {
    expect(computeRunRate(0, 0)).toBeNull();
    expect(formatRunRate(0, 0)).toBe('Unavailable');

    // 10 runs in 8 legal balls (1.2 overs): 10 / (8/6) = 7.50 (NOT 10 / 1.2 = 8.33)
    expect(computeRunRate(10, 8)).toBeCloseTo(7.5, 10);
    expect(formatRunRate(10, 8)).toBe('7.50');
    expect(formatRunRate(10, 8)).not.toBe('8.33');

    // 11 runs in 8 legal balls: 11 / (8/6) = 8.25
    expect(computeRunRate(11, 8)).toBeCloseTo(8.25, 10);
    expect(formatRunRate(11, 8)).toBe('8.25');

    // 18 runs in 11 legal balls: (6 * 18) / 11 = 9.8181... -> '9.82'
    expect(formatRunRate(18, 11)).toBe('9.82');
  });
});

describe('scoreboardReducer', () => {
  it('resets innings totals across buffered transitions and match rollover', () => {
    let state = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: { ...SNAPSHOT_EMPTY, runs: 50, wickets: 10, legalBalls: 30, lastSeq: 30 },
    });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: {
      ...makeLegalFrame(32, 4), inningsNumber: 2,
    } });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: {
      ...makeLegalFrame(31, 0), inningsNumber: 2, overLabel: '0.1', wicketDelta: 1,
    } });
    expect(state).toMatchObject({ innings: 2, runs: 4, wickets: 1, legalBalls: 2, lastAppliedCursor: 32 });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: {
      ...makeLegalFrame(33, 1), inningsNumber: 1, overLabel: '0.0', deliveryType: 'wide',
    } });
    expect(state).toMatchObject({ innings: 1, runs: 1, wickets: 0, legalBalls: 0, lastAppliedCursor: 33 });
    expect(state.balls.map(ball => ball.seq)).toEqual([33]);
  });

  it.each([
    { overLabel: '0.1', deliveryType: 'legal', runsDelta: 4, legalBalls: 1 },
    { overLabel: '0.0', deliveryType: 'wide', runsDelta: 1, legalBalls: 0 },
    { overLabel: '0.0', deliveryType: 'no-ball', runsDelta: 1, legalBalls: 0 },
  ] as const)('resets same-innings rollover on $deliveryType opening delivery', ({
    overLabel, deliveryType, runsDelta, legalBalls,
  }) => {
    const previous = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: { ...SNAPSHOT_EMPTY, runs: 3, wickets: 1, legalBalls: 6, lastSeq: 6 },
    });
    const frame: BallFrame = {
      ...makeLegalFrame(7, runsDelta), inningsNumber: 1, overLabel, deliveryType,
    };

    const next = scoreboardReducer(previous, { type: 'BALL_RECEIVED', frame });

    expect(next).toMatchObject({ innings: 1, runs: runsDelta, wickets: 0, legalBalls, lastAppliedCursor: 7 });
    expect(next.balls.map(ball => ball.seq)).toEqual([7]);
    expect(scoreboardReducer(next, { type: 'BALL_RECEIVED', frame })).toBe(next);
  });

  it('loads SNAPSHOT_EMPTY (lastSeq: 0) with 0/0, 0.0 overs, Unavailable RR, and empty feed', () => {
    const start = deepFreeze(initialScoreboardState());
    const next = scoreboardReducer(start, {
      type: 'SNAPSHOT_LOADED',
      snapshot: deepFreeze(SNAPSHOT_EMPTY),
    });

    expect(next.loadStatus).toBe('ready');
    expect(next.hasSnapshot).toBe(true);
    expect(next.matchId).toBe('demo');
    expect(next.innings).toBe(1);
    expect(next.runs).toBe(0);
    expect(next.wickets).toBe(0);
    expect(next.legalBalls).toBe(0);
    expect(next.lastAppliedCursor).toBe(0);
    expect(next.balls).toEqual([]);
    expect(next.pendingFrames).toEqual({});
    expect(formatOvers(next.legalBalls)).toBe('0.0');
    expect(computeRunRate(next.runs, next.legalBalls)).toBeNull();
    expect(formatRunRate(next.runs, next.legalBalls)).toBe('Unavailable');
  });

  it('loads SNAPSHOT_SEQ_12 as 10/1, 8 legal balls (1.2 overs), RR 7.50, and applies BALL_13_WIDE', () => {
    const afterSnap = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: deepFreeze(SNAPSHOT_SEQ_12),
    });

    expect(afterSnap.runs).toBe(10);
    expect(afterSnap.wickets).toBe(1);
    expect(afterSnap.legalBalls).toBe(8);
    expect(afterSnap.lastAppliedCursor).toBe(12);
    expect(afterSnap.balls).toHaveLength(12);
    expect(formatOvers(afterSnap.legalBalls)).toBe('1.2');
    expect(formatRunRate(afterSnap.runs, afterSnap.legalBalls)).toBe('7.50');

    const frozenSnapState = deepFreeze(afterSnap);
    const afterWide = scoreboardReducer(frozenSnapState, {
      type: 'BALL_RECEIVED',
      frame: deepFreeze(BALL_13_WIDE),
    });

    expect(afterWide.runs).toBe(11);
    expect(afterWide.wickets).toBe(1);
    expect(afterWide.legalBalls).toBe(8);
    expect(afterWide.lastAppliedCursor).toBe(13);
    expect(formatOvers(afterWide.legalBalls)).toBe('1.2');
    expect(formatRunRate(afterWide.runs, afterWide.legalBalls)).toBe('8.25');
    expect(afterWide.balls).toHaveLength(13);
    const lastRow = afterWide.balls[afterWide.balls.length - 1];
    expect(lastRow?.seq).toBe(13);
    expect(lastRow?.deliveryType).toBe('wide');
    expect(lastRow?.label).toBe('Wide');
  });

  it('suppresses duplicate and stale frames (seq <= lastAppliedCursor) as strict no-ops', () => {
    let state = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: SNAPSHOT_SEQ_12,
    });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: BALL_13_WIDE });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: BALL_14 });

    const frozen = deepFreeze(state);

    const dup14 = scoreboardReducer(frozen, {
      type: 'BALL_RECEIVED',
      frame: deepFreeze({ ...BALL_14, runsDelta: 6 }),
    });
    expect(dup14).toBe(frozen);
    expect(dup14.runs).toBe(13);
    expect(dup14.balls).toHaveLength(14);

    const stale12 = scoreboardReducer(frozen, {
      type: 'BALL_RECEIVED',
      frame: deepFreeze(makeLegalFrame(12, 4, '4 runs')),
    });
    expect(stale12).toBe(frozen);
    expect(stale12.lastAppliedCursor).toBe(14);
  });

  it('buffers out-of-order frames and drains contiguously when gap fills (REPL-009 / REPL-010)', () => {
    let state = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: SNAPSHOT_SEQ_12,
    });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: BALL_13_WIDE });
    const atSeq13 = deepFreeze(state);

    // Receive seq 15 before seq 14
    const after15 = scoreboardReducer(atSeq13, {
      type: 'BALL_RECEIVED',
      frame: deepFreeze(BALL_15),
    });

    expect(after15.runs).toBe(11);
    expect(after15.wickets).toBe(1);
    expect(after15.legalBalls).toBe(8);
    expect(after15.lastAppliedCursor).toBe(13);
    expect(after15.balls).toHaveLength(13);
    expect(after15.pendingFrames[15]).toEqual(BALL_15);

    // Duplicate out-of-order 15 does not mutate or overwrite buffer
    const dupBuffered15 = scoreboardReducer(deepFreeze(after15), {
      type: 'BALL_RECEIVED',
      frame: deepFreeze({ ...BALL_15, runsDelta: 6 }),
    });
    expect(dupBuffered15).toBe(after15);

    // Receive seq 16 while 14 is still missing
    const after16 = scoreboardReducer(deepFreeze(after15), {
      type: 'BALL_RECEIVED',
      frame: deepFreeze(BALL_16),
    });
    expect(after16.lastAppliedCursor).toBe(13);
    expect(after16.runs).toBe(11);
    expect(Object.keys(after16.pendingFrames)).toEqual(['15', '16']);

    // Receive seq 14 -> applies 14 and drains 15 and 16 contiguously in ascending order
    const converged = scoreboardReducer(deepFreeze(after16), {
      type: 'BALL_RECEIVED',
      frame: deepFreeze(BALL_14),
    });

    expect(converged.lastAppliedCursor).toBe(16);
    expect(converged.runs).toBe(18);
    expect(converged.wickets).toBe(1);
    expect(converged.legalBalls).toBe(11);
    expect(converged.pendingFrames).toEqual({});
    expect(converged.balls.map((b) => b.seq)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
  });

  describe('boundary validation', () => {
    it.each<{ name: string; badSnapshot: MatchSnapshot }>([
      {
        name: 'empty matchId',
        badSnapshot: { ...SNAPSHOT_EMPTY, matchId: '   ' },
      },
      {
        name: 'innings < 1',
        badSnapshot: { ...SNAPSHOT_EMPTY, innings: 0 },
      },
      {
        name: 'negative runs',
        badSnapshot: { ...SNAPSHOT_SEQ_12, runs: -1 },
      },
      {
        name: 'wickets > 10',
        badSnapshot: { ...SNAPSHOT_SEQ_12, wickets: 11 },
      },
      {
        name: 'lastSeq === 0 with non-zero runs',
        badSnapshot: { ...SNAPSHOT_EMPTY, runs: 1 },
      },
      {
        name: 'lastSeq === 0 with non-empty balls',
        badSnapshot: {
          ...SNAPSHOT_EMPTY,
          balls: [{ seq: 1, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Dot' }],
        },
      },
    ])('rejects invalid snapshot ($name) before and after hasSnapshot', ({ badSnapshot }) => {
      const before = scoreboardReducer(initialScoreboardState(), {
        type: 'SNAPSHOT_LOADED',
        snapshot: badSnapshot,
      });
      expect(before.loadStatus).toBe('error');
      expect(before.hasSnapshot).toBe(false);
      expect(before.connectionStatus).toBe('disconnected');

      const ready = deepFreeze(
        scoreboardReducer(initialScoreboardState(), {
          type: 'SNAPSHOT_LOADED',
          snapshot: SNAPSHOT_SEQ_12,
        }),
      );
      const after = scoreboardReducer(ready, {
        type: 'SNAPSHOT_LOADED',
        snapshot: badSnapshot,
      });
      expect(after).toBe(ready);
      expect(after.runs).toBe(10);
    });

    it('deduplicates, filters invalid/out-of-range rows, sorts ascending, and caps snapshot.balls at 20', () => {
      const rawRows: BallRow[] = [
        // Out of range (> lastSeq 25)
        { seq: 26, deliveryType: 'legal', runsDelta: 1, wicketDelta: 0, label: '1 run' },
        // Invalid wicket on wide
        { seq: 24, deliveryType: 'wide', runsDelta: 1, wicketDelta: 1, label: 'Bad wide' },
        // Valid rows unsorted with duplicate seq 10
        ...Array.from({ length: 23 }, (_, idx) => {
          const seq = 23 - idx;
          return {
            seq,
            deliveryType: 'legal' as const,
            runsDelta: 1,
            wicketDelta: 0 as const,
            label: '1 run',
          };
        }),
        { seq: 10, deliveryType: 'legal', runsDelta: 6, wicketDelta: 0, label: 'Duplicate 10' },
        // Invalid seq 0
        { seq: 0, deliveryType: 'legal', runsDelta: 0, wicketDelta: 0, label: 'Bad seq' },
      ];

      const loaded = scoreboardReducer(initialScoreboardState(), {
        type: 'SNAPSHOT_LOADED',
        snapshot: {
          matchId: 'demo',
          innings: 1,
          runs: 23,
          wickets: 0,
          legalBalls: 23,
          lastSeq: 25,
          balls: rawRows,
        },
      });

      expect(loaded.loadStatus).toBe('ready');
      expect(loaded.balls).toHaveLength(20);
      expect(loaded.balls.map((b) => b.seq)).toEqual(
        Array.from({ length: 20 }, (_, i) => i + 4),
      );
      expect(loaded.balls.find((b) => b.seq === 10)?.runsDelta).toBe(1);
    });

    it('ignores BALL_RECEIVED before hasSnapshot', () => {
      const initial = deepFreeze(initialScoreboardState());
      const next = scoreboardReducer(initial, {
        type: 'BALL_RECEIVED',
        frame: BALL_13_WIDE,
      });
      expect(next).toBe(initial);
    });

    it.each<{ name: string; frame: unknown }>([
      {
        name: 'bad deliveryType',
        frame: { ...BALL_13_WIDE, deliveryType: 'bye' },
      },
      {
        name: 'wicketDelta === 1 on wide (S02/K14)',
        frame: { ...BALL_13_WIDE, wicketDelta: 1 },
      },
      {
        name: 'wicketDelta === 1 on no-ball (S02/K14)',
        frame: {
          type: 'ball',
          seq: 13,
          deliveryType: 'no-ball',
          runsDelta: 1,
          wicketDelta: 1,
          label: 'No ball wicket',
        },
      },
      {
        name: 'negative runsDelta',
        frame: { ...makeLegalFrame(13), runsDelta: -1 },
      },
      {
        name: 'non-positive seq 0',
        frame: makeLegalFrame(0),
      },
      {
        name: 'non-integer seq 13.5',
        frame: makeLegalFrame(13.5),
      },
      {
        name: 'invalid wicketDelta 2',
        frame: { ...makeLegalFrame(13), wicketDelta: 2 },
      },
    ])('rejects invalid BALL_RECEIVED ($name)', ({ frame }) => {
      const base = deepFreeze(
        scoreboardReducer(initialScoreboardState(), {
          type: 'SNAPSHOT_LOADED',
          snapshot: SNAPSHOT_SEQ_12,
        }),
      );
      const next = scoreboardReducer(base, {
        type: 'BALL_RECEIVED',
        frame: frame as BallFrame,
      });
      expect(next).toBe(base);
    });

    it('rejects BALL_RECEIVED when wickets would exceed 10', () => {
      const tenWicketsSnapshot: MatchSnapshot = {
        ...SNAPSHOT_EMPTY,
        runs: 50,
        wickets: 10,
        legalBalls: 30,
        lastSeq: 30,
      };
      const base = deepFreeze(
        scoreboardReducer(initialScoreboardState(), {
          type: 'SNAPSHOT_LOADED',
          snapshot: tenWicketsSnapshot,
        }),
      );
      const eleventhWicket: BallFrame = {
        type: 'ball',
        seq: 31,
        deliveryType: 'legal',
        runsDelta: 0,
        wicketDelta: 1,
        label: 'Wicket',
      };
      const next = scoreboardReducer(base, {
        type: 'BALL_RECEIVED',
        frame: eleventhWicket,
      });
      expect(next).toBe(base);
      expect(next.wickets).toBe(10);
    });
  });

  it('caps ball feed at the most recent 20 rows in ascending seq order', () => {
    let state: ScoreboardState = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: SNAPSHOT_EMPTY,
    });

    for (let seq = 1; seq <= 25; seq += 1) {
      state = scoreboardReducer(state, {
        type: 'BALL_RECEIVED',
        frame: makeLegalFrame(seq, 1, `Ball ${seq}`),
      });
    }

    expect(state.runs).toBe(25);
    expect(state.legalBalls).toBe(25);
    expect(state.lastAppliedCursor).toBe(25);
    expect(state.balls).toHaveLength(20);
    expect(state.chatBalls).toHaveLength(25);
    expect(state.balls.map((b) => b.seq)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 6),
    );
  });

  it('preserves score (11/1) and cursor (13) on CONNECTION_STATUS_CHANGED(reconnecting)', () => {
    let state = scoreboardReducer(initialScoreboardState(), {
      type: 'SNAPSHOT_LOADED',
      snapshot: SNAPSHOT_SEQ_12,
    });
    state = scoreboardReducer(state, { type: 'BALL_RECEIVED', frame: BALL_13_WIDE });
    state = scoreboardReducer(state, {
      type: 'CONNECTION_STATUS_CHANGED',
      status: 'connected',
    });

    const reconnecting = scoreboardReducer(deepFreeze(state), {
      type: 'CONNECTION_STATUS_CHANGED',
      status: 'reconnecting',
    });

    expect(reconnecting.connectionStatus).toBe('reconnecting');
    expect(reconnecting.runs).toBe(11);
    expect(reconnecting.wickets).toBe(1);
    expect(reconnecting.legalBalls).toBe(8);
    expect(reconnecting.lastAppliedCursor).toBe(13);
    expect(reconnecting.balls).toHaveLength(13);
  });

  it('handles SNAPSHOT_FAILED by setting error before hasSnapshot and leaving score intact after', () => {
    const failedInitial = scoreboardReducer(deepFreeze(initialScoreboardState()), {
      type: 'SNAPSHOT_FAILED',
      message: 'Network timeout',
    });
    expect(failedInitial.loadStatus).toBe('error');
    expect(failedInitial.errorMessage).toBe('Network timeout');
    expect(failedInitial.connectionStatus).toBe('disconnected');

    const ready = deepFreeze(
      scoreboardReducer(initialScoreboardState(), {
        type: 'SNAPSHOT_LOADED',
        snapshot: SNAPSHOT_SEQ_12,
      }),
    );
    const failedAfter = scoreboardReducer(ready, {
      type: 'SNAPSHOT_FAILED',
      message: 'Late error',
    });
    expect(failedAfter).toBe(ready);
    expect(failedAfter.loadStatus).toBe('ready');
    expect(failedAfter.runs).toBe(10);
  });
});
