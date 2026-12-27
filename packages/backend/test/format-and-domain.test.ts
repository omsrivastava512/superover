import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadCalibratedWeights,
  seededRng,
  toPerMatchSeqCredits,
  verifyCycleReplay,
  verifyGlobalSeqMonotonic,
  type CreditedDelivery,
} from '../src/domain.js';
import { formatBallFrame, formatBallLabel } from '../src/format.js';
import { MatchSimulator } from '../src/simulator.js';
import { JsonFileStore } from '../src/store.js';
import type { Clock } from '../src/types.js';

function makeCredit(overrides: Partial<CreditedDelivery>): CreditedDelivery {
  return {
    matchId: 'demo',
    inningsNumber: 1,
    overIndex: 0,
    striker: 'a-sharma',
    bowler: 'q-bose',
    deliveryType: 'legal',
    legalBall: true,
    teamDelta: 0,
    batterDelta: 0,
    extrasDelta: 0,
    qualifier: 'none',
    ...overrides,
  };
}

function makeFakeClock(startMs = 1_000_000): Clock & { nowMs: number } {
  let id = 1;
  const clock = {
    nowMs: startMs,
    now: () => clock.nowMs,
    setTimeout: () => id++,
    clearTimeout: () => {},
  };
  return clock;
}

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-domain-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('formatBallLabel & formatBallFrame (DLOG-011, DLOG-013)', () => {
  it('formats dot, runs, wide, no-ball (+runs), and wickets exactly', () => {
    expect(formatBallLabel(makeCredit({ teamDelta: 0, batterDelta: 0 }))).toBe('Dot');
    expect(formatBallLabel(makeCredit({ teamDelta: 1, batterDelta: 1, qualifier: 'running' }))).toBe('1 run');
    expect(formatBallLabel(makeCredit({ teamDelta: 2, batterDelta: 2, qualifier: 'running' }))).toBe('2 runs');
    expect(formatBallLabel(makeCredit({ teamDelta: 3, batterDelta: 3, qualifier: 'running' }))).toBe('3 runs');
    expect(formatBallLabel(makeCredit({ teamDelta: 4, batterDelta: 4, qualifier: 'boundary' }))).toBe('4 runs');
    expect(formatBallLabel(makeCredit({ teamDelta: 6, batterDelta: 6, qualifier: 'boundary' }))).toBe('6 runs');

    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'wide', legalBall: false, teamDelta: 1, extrasDelta: 1 }),
      ),
    ).toBe('Wide');

    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 1, extrasDelta: 1, batterDelta: 0 }),
      ),
    ).toBe('No ball');
    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 2, extrasDelta: 1, batterDelta: 1, qualifier: 'running' }),
      ),
    ).toBe('No ball +1');
    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 3, extrasDelta: 1, batterDelta: 2, qualifier: 'running' }),
      ),
    ).toBe('No ball +2');
    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 4, extrasDelta: 1, batterDelta: 3, qualifier: 'running' }),
      ),
    ).toBe('No ball +3');
    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 5, extrasDelta: 1, batterDelta: 4, qualifier: 'boundary' }),
      ),
    ).toBe('No ball +4');
    expect(
      formatBallLabel(
        makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 7, extrasDelta: 1, batterDelta: 6, qualifier: 'boundary' }),
      ),
    ).toBe('No ball +6');
    expect(
      formatBallLabel(
        makeCredit({ teamDelta: 4, batterDelta: 4, qualifier: 'running' }),
      ),
    ).toBe('4 runs');
    expect(
      formatBallLabel(
        makeCredit({ teamDelta: 6, batterDelta: 6, qualifier: 'running' }),
      ),
    ).toBe('6 runs');

    expect(
      formatBallLabel(makeCredit({ deliveryType: 'wicket', dismissal: 'bowled' })),
    ).toBe('Wicket: bowled');
    expect(
      formatBallLabel(makeCredit({ deliveryType: 'wicket', dismissal: 'caught' })),
    ).toBe('Wicket: caught');
    expect(
      formatBallLabel(makeCredit({ deliveryType: 'wicket', dismissal: 'lbw' })),
    ).toBe('Wicket: LBW');
  });

  it('sets overLabel only on the first ball of a new over and maps deliveryType', () => {
    const firstLegal = formatBallFrame(1, makeCredit({ overIndex: 0, legalBall: true }), true);
    expect(firstLegal.overLabel).toBe('0.1');
    expect(firstLegal.deliveryType).toBe('legal');

    const firstWide = formatBallFrame(
      1,
      makeCredit({ overIndex: 2, deliveryType: 'wide', legalBall: false, teamDelta: 1, extrasDelta: 1 }),
      true,
    );
    expect(firstWide.overLabel).toBe('2.0');
    expect(firstWide.deliveryType).toBe('wide');

    const secondBall = formatBallFrame(2, makeCredit({ overIndex: 0, legalBall: true }), false);
    expect('overLabel' in secondBall).toBe(false);

    const wicketFrame = formatBallFrame(
      3,
      makeCredit({ deliveryType: 'wicket', dismissal: 'caught' }),
      false,
    );
    expect(wicketFrame.deliveryType).toBe('legal');
    expect(wicketFrame.wicketDelta).toBe(1);
    expect(wicketFrame.runsDelta).toBe(0);

    const nbFrame = formatBallFrame(
      4,
      makeCredit({ deliveryType: 'noball', legalBall: false, teamDelta: 2, extrasDelta: 1, batterDelta: 1, qualifier: 'running' }),
      false,
    );
    expect(nbFrame.deliveryType).toBe('no-ball');
    expect(nbFrame.runsDelta).toBe(2);
    expect(nbFrame.wicketDelta).toBe(0);
    expect(nbFrame.label).toBe('No ball +1');
  });
});

describe('Domain adapter & calibrated weights (Q2, D05, T15)', () => {
  it('loads and validates the 18-state offline-calibrated probabilities JSON with positive rare floors (S14)', () => {
    const weights = loadCalibratedWeights();
    expect(Object.keys(weights)).toHaveLength(18);
    expect(weights.legal_dot).toBeGreaterThan(0);
    expect(weights.simple_wide).toBeGreaterThan(0);
    expect(weights.noball__3).toBeGreaterThan(0);
    expect(weights.legal_six__non_boundary).toBeGreaterThan(0);
  });

  it('remaps global D05 seq to 1-based per-match seq without mutating input', () => {
    const globalCredits = [
      makeCredit({ seq: 51 }),
      makeCredit({ seq: 52 }),
      makeCredit({ seq: 53 }),
    ];
    const adapted = toPerMatchSeqCredits(globalCredits);
    expect(adapted.map((c) => c.seq)).toEqual([1, 2, 3]);
    expect(globalCredits.map((c) => c.seq)).toEqual([51, 52, 53]);
  });

  it('loops across innings and matches with monotonic D05 seq and verified T15 replay', async () => {
    const dir = makeTempDir();
    const store = new JsonFileStore(dir);
    const clock = makeFakeClock();
    const sim = new MatchSimulator({
      store,
      weights: loadCalibratedWeights(),
      rng: seededRng(2026),
      clock,
      tickIntervalMs: 2700,
    });
    sim.start(false);

    let sawMatch2 = false;
    let match1EndSeq = 0;
    const allEntries = [];

    for (let i = 0; i < 160; i++) {
      clock.nowMs += 2700;
      const entry = await sim.step();
      allEntries.push(entry);
      if (entry.matchCycle === 1) {
        match1EndSeq = entry.seq;
      }
      if (entry.matchCycle === 2) {
        sawMatch2 = true;
        break;
      }
    }

    expect(sawMatch2).toBe(true);
    expect(match1EndSeq).toBeGreaterThan(0);
    expect(allEntries[allEntries.length - 1]!.seq).toBe(match1EndSeq + 1);
    expect(verifyGlobalSeqMonotonic(allEntries, 1)).toEqual({ ok: true });

    const cycle1Balls = store.getBallsForCycle('demo', 1);
    const cycle2Balls = store.getBallsForCycle('demo', 2);
    expect(cycle1Balls.length).toBeGreaterThan(0);
    expect(cycle2Balls.length).toBe(1);
    expect(cycle2Balls[0]!.seq).toBe(match1EndSeq + 1);

    // Verify corrupted global seq fails verifyCycleReplay
    const active = sim.getActiveCycle()!;
    const badCycleBalls = [
      { ...cycle2Balls[0]!, seq: cycle2Balls[0]!.seq + 5 },
    ];
    expect(verifyCycleReplay(active, badCycleBalls).verified).toBe(false);

    // Verify overLabel appears on exactly the first ball of every (cycle, innings, over)
    const firstBall = cycle1Balls[0]!;
    expect(firstBall.frame.overLabel).toMatch(/^0\.[01]$/);
    const seenOvers = new Set<string>();
    for (const entry of allEntries) {
      expect(entry.frame.inningsNumber).toBe(entry.credit.inningsNumber);
      const overKey = `${entry.matchCycle}:${entry.credit.inningsNumber}:${entry.credit.overIndex}`;
      const isFirst = !seenOvers.has(overKey);
      seenOvers.add(overKey);
      if (isFirst) {
        const expectedBallInOver = entry.credit.legalBall ? 1 : 0;
        expect(entry.frame.overLabel).toBe(`${entry.credit.overIndex}.${expectedBallInOver}`);
      } else {
        expect('overLabel' in entry.frame).toBe(false);
      }
    }

    store.close();
  });
});
