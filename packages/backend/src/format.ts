import type { CreditedDelivery } from '../../cricket-domain/src/index.js';
import type { BallFrame, WireDeliveryType } from './types.js';

function mapDeliveryType(credit: CreditedDelivery): WireDeliveryType {
  switch (credit.deliveryType) {
    case 'wide':
      return 'wide';
    case 'noball':
      return 'no-ball';
    case 'legal':
    case 'wicket':
      return 'legal';
  }
}

/**
 * Outcome label per DLOG-011 and DLOG-013:
 * - Wicket: "Wicket: bowled" / "Wicket: caught" / "Wicket: LBW"
 * - Wide: "Wide"
 * - No-ball: "No ball", appending "+<runs>" when runs are off the bat
 * - Legal dot: "Dot"
 * - Legal runs: "1 run" / "2 runs" / "3 runs" / "4 runs" / "6 runs"
 */
export function formatBallLabel(credit: CreditedDelivery): string {
  if (credit.dismissal !== undefined) {
    const kind = credit.dismissal === 'lbw' ? 'LBW' : credit.dismissal;
    return `Wicket: ${kind}`;
  }
  if (credit.deliveryType === 'wide') {
    return 'Wide';
  }
  if (credit.deliveryType === 'noball') {
    return credit.batterDelta > 0
      ? `No ball +${credit.batterDelta}`
      : 'No ball';
  }
  if (credit.teamDelta === 0) {
    return 'Dot';
  }
  if (credit.teamDelta === 1) {
    return '1 run';
  }
  return `${credit.teamDelta} runs`;
}

/**
 * Formats a canonical credited delivery into the exact web `BallFrame` shape.
 * Per DLOG-011, `overLabel` is set ONLY on the first delivery of a new over
 * (`O.B`, where `O` is 0-based over index and `B` is 1 for a legal ball or 0
 * for an opening wide/no-ball); omitted otherwise.
 */
export function formatBallFrame(
  seq: number,
  credit: CreditedDelivery,
  isFirstBallOfOver: boolean,
): BallFrame {
  const wicketDelta: 0 | 1 = credit.dismissal !== undefined ? 1 : 0;
  const base: BallFrame = {
    type: 'ball',
    seq,
    inningsNumber: credit.inningsNumber,
    deliveryType: mapDeliveryType(credit),
    runsDelta: credit.teamDelta,
    wicketDelta,
    label: formatBallLabel(credit),
  };

  if (isFirstBallOfOver) {
    const ballInOver = credit.legalBall ? 1 : 0;
    return {
      ...base,
      overLabel: `${credit.overIndex}.${ballInOver}`,
    };
  }

  return base;
}
