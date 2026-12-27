import type { BallRow } from './types';

/**
 * Keep a bounded chronological history without losing the over anchor.
 * If trimming removes the anchor, materialize the first retained row's
 * derived label so subsequent trims and feed rendering retain context.
 * Never infer an over when no valid explicit anchor is available.
 */
export function retainBallHistory(balls: readonly BallRow[], limit: number): BallRow[] {
  const retained = balls.slice(-limit);
  const first = retained[0];
  if (balls.length <= limit || first === undefined || first.overLabel !== undefined) {
    return retained;
  }

  let overIndex: number | null = null;
  let legalInOver = 0;
  const firstIndex = balls.length - retained.length;
  for (const ball of balls.slice(0, firstIndex + 1)) {
    if (ball.overLabel !== undefined) {
      const match = /^(\d+)\.(\d+)/.exec(ball.overLabel.trim());
      if (match?.[1] !== undefined && match[2] !== undefined) {
        overIndex = Number.parseInt(match[1], 10);
        legalInOver = Number.parseInt(match[2], 10);
      } else {
        overIndex = null;
        legalInOver = 0;
      }
    } else if (overIndex !== null && ball.deliveryType === 'legal') {
      legalInOver += 1;
    }
  }

  if (overIndex !== null) {
    const suffix = first.deliveryType === 'wide' ? ' WD' : first.deliveryType === 'no-ball' ? ' NB' : '';
    retained[0] = { ...first, overLabel: `${overIndex}.${legalInOver}${suffix}` };
  }
  return retained;
}
