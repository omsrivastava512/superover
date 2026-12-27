import { PREDICTION_BUCKETS, type LeaderboardEntry, type PredictionBucket } from '../fan/predictionsFixtures';
import { BALLS_PER_OVER, TOTAL_OVERS } from '../scoreboard-metrics';
import type { DemoDelivery } from '../fixtures';

export interface DemoPick {
  readonly fanId: string;
  readonly fanName: string;
  readonly matchCycle: number;
  readonly innings: number;
  readonly over: number;
  readonly bucket: PredictionBucket;
}

export type DemoResult = DemoPick & (
  | { readonly kind: 'settled'; readonly runs: number; readonly points: number; readonly atSeq: number }
  | { readonly kind: 'void'; readonly atSeq: number }
);

export interface DemoRank extends LeaderboardEntry {
  readonly fanId: string;
}

export function demoTargetOver(deliveries: readonly DemoDelivery[], ended: boolean): number | null {
  const last = deliveries.at(-1);
  if (ended || last === undefined) {
    return null;
  }
  const target = last.over + 1;
  return target <= TOTAL_OVERS ? target : null;
}

export function settleDemoPicks(
  picks: readonly DemoPick[],
  deliveries: readonly DemoDelivery[],
  ended: boolean,
  currentInnings: number,
): readonly DemoResult[] {
  const results: DemoResult[] = [];
  for (const pick of picks) {
    const balls = deliveries.filter((ball) => ball.innings === pick.innings && ball.over === pick.over);
    const inningsEnded = pick.innings < currentInnings || (pick.innings === currentInnings && ended);
    const last = balls.at(-1);
    const complete = balls.filter((ball) => ball.deliveryType === 'legal').length === BALLS_PER_OVER;
    if (last !== undefined && (complete || inningsEnded)) {
      const runs = balls.reduce((total, ball) => total + ball.runsDelta, 0);
      const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
      const chosen = PREDICTION_BUCKETS.findIndex((option) => option.value === pick.bucket);
      const distance = Math.abs(chosen - actual);
      results.push({ ...pick, kind: 'settled', runs, points: distance === 0 ? 10 : distance === 1 ? 3 : 0, atSeq: last.seq });
    } else if (inningsEnded && last === undefined) {
      results.push({ ...pick, kind: 'void', atSeq: deliveries.filter((ball) => ball.innings === pick.innings).at(-1)?.seq ?? 0 });
    }
  }
  return results.sort((a, b) => a.atSeq - b.atSeq || a.over - b.over);
}

export function rankDemoFans(
  picks: readonly DemoPick[],
  results: readonly DemoResult[],
  currentFanId: string | undefined,
  seeded: boolean,
): readonly DemoRank[] {
  const totals = new Map<string, { fanName: string; points: number; reachedAt: number }>(seeded ? [
    ['fixture-aarav', { fanName: 'Aarav', points: 23, reachedAt: -10 }],
    ['fixture-meera', { fanName: 'Meera', points: 20, reachedAt: -9 }],
    ['fixture-rohan', { fanName: 'Rohan', points: 13, reachedAt: -8 }],
    ['fixture-kavya', { fanName: 'Kavya', points: 10, reachedAt: -7 }],
    ['fixture-vikram', { fanName: 'Vikram', points: 6, reachedAt: -6 }],
    ['fixture-priya', { fanName: 'Priya', points: 5, reachedAt: -5 }],
    ['fixture-arjun', { fanName: 'Arjun', points: 4, reachedAt: -4 }],
    ['fixture-neha', { fanName: 'Neha', points: 3, reachedAt: -3 }],
    ['fixture-kabir', { fanName: 'Kabir', points: 2, reachedAt: -2 }],
    ['fixture-diya', { fanName: 'Diya', points: 1, reachedAt: -1 }],
  ] : []);
  for (const pick of picks) {
    if (!totals.has(pick.fanId)) {
      totals.set(pick.fanId, { fanName: pick.fanName, points: 0, reachedAt: 0 });
    }
  }
  for (const result of results) {
    if (result.kind !== 'settled') {
      continue;
    }
    const prior = totals.get(result.fanId);
    if (prior === undefined || result.points > 0) {
      totals.set(result.fanId, {
        fanName: result.fanName,
        points: (prior?.points ?? 0) + result.points,
        reachedAt: result.atSeq,
      });
    }
  }

  return [...totals.entries()]
    .sort(([, a], [, b]) => b.points - a.points || a.reachedAt - b.reachedAt)
    .map(([fanId, entry], index) => ({
      fanId,
      rank: index + 1,
      fanName: entry.fanName,
      points: entry.points,
      isCurrentFan: fanId === currentFanId,
    }));
}
