import { describe, expect, it } from 'vitest';
import type { ScoreboardState } from '../src/types';
import {
  ALL_OUT_WICKETS,
  BALLS_PER_OVER,
  computeBallsRemaining,
  computeCurrentRunRate,
  computeProjectedTotal,
  computeRequiredRunRate,
  formatChaseStatement,
  getNextTargetOver,
  TOTAL_LEGAL_BALLS,
  TOTAL_OVERS,
} from '../src/scoreboard-metrics';

function makeState(overrides: Partial<ScoreboardState> = {}): ScoreboardState {
  return {
    loadStatus: 'ready',
    connectionStatus: 'connected',
    hasSnapshot: true,
    matchId: 'demo',
    innings: 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    lastAppliedCursor: 0,
    pendingFrames: {},
    balls: [],
    errorMessage: null,
    ...overrides,
  };
}

describe('scoreboard-metrics - constants', () => {
  it('exports the approved Super Over totals', () => {
    expect(BALLS_PER_OVER).toBe(6);
    expect(TOTAL_OVERS).toBe(5);
    expect(TOTAL_LEGAL_BALLS).toBe(30);
    expect(ALL_OUT_WICKETS).toBe(10);
  });
});

describe('scoreboard-metrics - computeCurrentRunRate', () => {
  it('returns null when no legal ball bowled or runs invalid', () => {
    expect(computeCurrentRunRate(makeState({ legalBalls: 0, runs: 0 }))).toBeNull();
    expect(computeCurrentRunRate(makeState({ legalBalls: 6, runs: Number.NaN }))).toBeNull();
    expect(computeCurrentRunRate(makeState({ legalBalls: 6, runs: -1 }))).toBeNull();
    expect(computeCurrentRunRate(makeState({ legalBalls: Number.NaN, runs: 10 }))).toBeNull();
  });

  it('computes runs per over (not per innings)', () => {
    expect(computeCurrentRunRate(makeState({ legalBalls: 6, runs: 12 }))).toBeCloseTo(12, 10);
    expect(computeCurrentRunRate(makeState({ legalBalls: 8, runs: 10 }))).toBeCloseTo(7.5, 10);
  });
});

describe('scoreboard-metrics - computeBallsRemaining', () => {
  it('returns 30 when no balls bowled, and 0 at 30', () => {
    expect(computeBallsRemaining(makeState({ legalBalls: 0 }))).toBe(30);
    expect(computeBallsRemaining(makeState({ legalBalls: 30 }))).toBe(0);
  });

  it('clamps invalid/negative inputs', () => {
    expect(computeBallsRemaining(makeState({ legalBalls: -5 }))).toBe(30);
    expect(computeBallsRemaining(makeState({ legalBalls: Infinity }))).toBe(30);
  });

  it('returns 15 at 15 legal balls', () => {
    expect(computeBallsRemaining(makeState({ legalBalls: 15 }))).toBe(15);
  });
});

describe('scoreboard-metrics - getNextTargetOver', () => {
  const cases: Array<[number, number | null]> = [
    [0, 2],
    [1, 2],
    [5, 2],
    [6, 3],
    [8, 3],
    [12, 4],
    [17, 4],
    [18, 5],
    [23, 5],
    [24, null],
    [29, null],
    [30, null],
    [31, null],
  ];

  it.each(cases)(
    'legalBalls=%i → targetOver=%s',
    (legalBalls, expected) => {
      expect(getNextTargetOver(legalBalls)).toBe(expected);
    },
  );

  it('returns null for invalid inputs or all out (10 wickets)', () => {
    expect(getNextTargetOver(Number.NaN)).toBeNull();
    expect(getNextTargetOver(Infinity)).toBeNull();
    expect(getNextTargetOver(-1)).toBeNull();
    expect(getNextTargetOver(8, 10)).toBeNull();
    expect(getNextTargetOver(8, 9)).toBe(3);
    expect(getNextTargetOver(8, Number.NaN)).toBeNull();
    expect(getNextTargetOver(8, -1)).toBeNull();
  });
});

describe('scoreboard-metrics - computeProjectedTotal', () => {
  it('returns null when no legal ball bowled or runs invalid', () => {
    expect(computeProjectedTotal(makeState({ legalBalls: 0, runs: 0 }))).toBeNull();
    expect(computeProjectedTotal(makeState({ legalBalls: 6, runs: Number.NaN }))).toBeNull();
    expect(computeProjectedTotal(makeState({ legalBalls: 6, runs: -5 }))).toBeNull();
  });

  it('returns a ceiling projection for an ongoing innings', () => {
    // 12 runs off 6 balls → RR = 2.0 runs per ball → projected = 60
    const result = computeProjectedTotal(makeState({ legalBalls: 6, runs: 12 }));
    expect(result).toBe(60);
  });

  it('avoids IEEE-754 ceil off-by-one errors on exact integer totals', () => {
    expect(computeProjectedTotal(makeState({ legalBalls: 30, runs: 31 }))).toBe(31);
    expect(computeProjectedTotal(makeState({ legalBalls: 6, runs: 25 }))).toBe(125);
    expect(computeProjectedTotal(makeState({ legalBalls: 12, runs: 50 }))).toBe(125);
    expect(computeProjectedTotal(makeState({ legalBalls: 15, runs: 31 }))).toBe(62);
  });

  it('never projects below current score', () => {
    // 0 runs off 12 balls → projected = 0, current score = 0
    const result = computeProjectedTotal(makeState({ legalBalls: 12, runs: 0 }));
    expect(result).toBe(0);
  });
});

describe('scoreboard-metrics - computeRequiredRunRate', () => {
  it('returns null when target or runs is missing/invalid', () => {
    expect(computeRequiredRunRate(makeState({ innings: 2, legalBalls: 0, runs: 0 }), undefined)).toBeNull();
    expect(computeRequiredRunRate(makeState({ innings: 2, legalBalls: 0, runs: 0 }), null)).toBeNull();
    expect(computeRequiredRunRate(makeState({ innings: 2, legalBalls: 6, runs: 12 }), Number.NaN)).toBeNull();
    expect(computeRequiredRunRate(makeState({ innings: 2, legalBalls: 6, runs: Number.NaN }), 30)).toBeNull();
    expect(computeRequiredRunRate(makeState({ innings: 2, legalBalls: 6, runs: -1 }), 30)).toBeNull();
  });

  it('returns null when balls remaining is zero', () => {
    expect(
      computeRequiredRunRate(makeState({ innings: 2, legalBalls: 30, runs: 12 }), 20),
    ).toBeNull();
  });

  it('returns null when chase is already won', () => {
    expect(
      computeRequiredRunRate(makeState({ innings: 2, legalBalls: 12, runs: 24 }), 20),
    ).toBeNull();
  });

  it('returns required runs per over for a live chase', () => {
    // target=30, runs=12, 24 balls (4.0 overs) left → (18/24) * 6 = 4.5
    const state = makeState({ innings: 2, legalBalls: 6, runs: 12 });
    expect(computeRequiredRunRate(state, 30)).toBeCloseTo(4.5, 10);
  });
});

describe('scoreboard-metrics - formatChaseStatement', () => {
  it('returns null when target/runs missing or invalid, or innings complete', () => {
    const state = makeState({ innings: 2, legalBalls: 30, runs: 12 });
    expect(formatChaseStatement(state, undefined, 'Blasters')).toBeNull();
    expect(formatChaseStatement(state, null, 'Blasters')).toBeNull();
    expect(formatChaseStatement(makeState({ innings: 2, legalBalls: 6, runs: 12 }), Number.NaN, 'Blasters')).toBeNull();
    expect(formatChaseStatement(makeState({ innings: 2, legalBalls: 6, runs: Number.NaN }), 30, 'Blasters')).toBeNull();
    expect(formatChaseStatement(makeState({ innings: 2, legalBalls: 6, runs: -1 }), 30, 'Blasters')).toBeNull();
  });

  it('returns null when chase is already won', () => {
    expect(
      formatChaseStatement(makeState({ innings: 2, legalBalls: 0, runs: 20 }), 20, 'Blasters'),
    ).toBeNull();
  });

  it('uses full overs when multiple overs remain', () => {
    // target=30, runs=12, 30 balls left → "need 18 runs off 5.0 overs"
    const state = makeState({ innings: 2, legalBalls: 0, runs: 12 });
    expect(formatChaseStatement(state, 30, 'Blasters')).toBe(
      'Blasters need 18 runs off 5.0 overs.',
    );
  });

  it('uses singular "over" when exactly 1.0 over (6 balls) remains', () => {
    const state = makeState({ innings: 2, legalBalls: 24, runs: 24 });
    expect(formatChaseStatement(state, 30, 'Blasters')).toBe(
      'Blasters need 6 runs off 1.0 over.',
    );
  });

  it('uses balls (not overs) when fewer than 6 balls remain', () => {
    // target=30, runs=28, 3 balls left → "need 2 runs off 3 balls"
    const state = makeState({ innings: 2, legalBalls: 27, runs: 28 });
    expect(formatChaseStatement(state, 30, 'Blasters')).toBe(
      'Blasters need 2 runs off 3 balls.',
    );
  });

  it('falls back to "Batting side" when no team name supplied', () => {
    const state = makeState({ innings: 2, legalBalls: 0, runs: 12 });
    expect(formatChaseStatement(state, 30, undefined)).toContain('Batting side');
    expect(formatChaseStatement(state, 30, '')).toContain('Batting side');
    expect(formatChaseStatement(state, 30, '   ')).toContain('Batting side');
  });

  it('uses singular "run/ball" when needed', () => {
    // target=30, runs=29, 1 ball left
    const state = makeState({ innings: 2, legalBalls: 29, runs: 29 });
    expect(formatChaseStatement(state, 30, 'Blasters')).toBe(
      'Blasters need 1 run off 1 ball.',
    );
  });
});

describe('scoreboard-metrics - all-out innings', () => {
  it('retains live metrics at nine wickets', () => {
    const state = makeState({ innings: 2, runs: 42, wickets: 9, legalBalls: 18 });
    expect(computeBallsRemaining(state)).toBe(12);
    expect(computeCurrentRunRate(state)).toBe(14);
    expect(computeProjectedTotal(state)).toBe(70);
    expect(computeRequiredRunRate(state, 65)).toBe(11.5);
    expect(formatChaseStatement(state, 65, 'Blasters')).toBe('Blasters need 23 runs off 2.0 overs.');
    expect(getNextTargetOver(state.legalBalls, state.wickets)).toBe(5);
  });

  it('ends forward-looking metrics at ten wickets while retaining the final score and run rate', () => {
    const state = makeState({ innings: 2, runs: 42, wickets: 10, legalBalls: 18 });
    expect(computeBallsRemaining(state)).toBe(0);
    expect(computeCurrentRunRate(state)).toBe(14);
    expect(computeProjectedTotal(state)).toBe(42);
    expect(computeRequiredRunRate(state, 65)).toBeNull();
    expect(formatChaseStatement(state, 65, 'Blasters')).toBeNull();
    expect(getNextTargetOver(state.legalBalls, state.wickets)).toBeNull();
  });

  it('handles all out without legal deliveries and preserves invalid-run validation', () => {
    const state = makeState({ innings: 2, runs: 10, wickets: 10, legalBalls: 0 });
    expect(computeBallsRemaining(state)).toBe(0);
    expect(computeCurrentRunRate(state)).toBeNull();
    expect(computeProjectedTotal(state)).toBe(10);
    expect(computeProjectedTotal({ ...state, runs: Number.NaN })).toBeNull();
    expect(computeRequiredRunRate(state, 20)).toBeNull();
    expect(formatChaseStatement(state, 20, 'Blasters')).toBeNull();
  });
});
