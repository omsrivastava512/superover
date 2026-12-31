import { useState } from 'react';
import type { BallRow } from '../types';
import { BoundaryArt, MotionArt, noBallBoundary, type DeliveryVariant } from './DeliveryAnimations';

export {
  BOUNDARY_DURATION,
  BoundaryArt,
  chooseBoundary,
  chooseDeliveryVariant,
  FOUR_VARIANTS,
  SIX_VARIANTS,
  type BoundaryVariant,
  type DeliveryVariant,
} from './DeliveryAnimations';

export function deliveryTitle(ball: BallRow): string {
  if (ball.wicketDelta) return 'Wicket.';
  const batRuns = ball.batRuns ?? (ball.deliveryType === 'legal' ? ball.runsDelta : 0);
  const runs = ({ 0: 'Dot ball.', 1: 'Single.', 2: 'Two runs.', 3: 'Three runs.', 4: 'Four.', 6: 'Six.' } as Record<number, string>)[batRuns];
  if (ball.deliveryType === 'wide') return 'Wide.';
  const boundary = noBallBoundary(ball);
  if (boundary) return 'No-ball + ' + boundary;
  if (ball.deliveryType === 'no-ball') return batRuns ? 'No-ball + ' + (runs ?? ball.label).toLowerCase() : 'No-ball.';
  return runs ?? ball.label;
}

function DeliveryCaption({ options }: { options: readonly string[] }) {
  const [index] = useState(() => Math.floor(Math.random() * options.length));
  return <p className="impact__caption">{options[index % options.length]!.replace(/\.$/, '')}</p>;
}

export function ImpactDelivery({ ball, variant, animate, preview, playbackKey, wickets }: {
  wickets?: number;
  ball: BallRow | undefined;
  variant: DeliveryVariant | undefined;
  animate: boolean;
  preview: boolean;
  playbackKey: number;
}) {
  const boundary = variant?.runs === 4 || variant?.runs === 6 ? variant : undefined;
  const running = variant?.runs === 1 || variant?.runs === 2 || variant?.runs === 3 ? variant.shot : undefined;
  const noBallRuns = ball && noBallBoundary(ball);
  const wicket = !preview && ball?.wicketDelta === 1;
  const extra = !boundary && ball && ball.deliveryType !== 'legal';
  const total = preview && boundary ? boundary.runs : ball?.runsDelta;
  const title = wicket ? 'Out.' : running?.label ?? (preview && boundary
    ? (boundary.runs === 4 ? 'Four.' : 'Six.')
    : ball ? deliveryTitle(ball) : 'Awaiting delivery');
  const category = wicket ? 'Wicket' : extra ? 'Extra' : boundary ? 'Boundary' : running ? 'Running' : 'Delivery';
  let captions: readonly string[] = [];
  if (wicket) {
    captions = wickets === 1
      ? ['Back to the pavilion.', 'One down.']
      : ['Back to the pavilion.'];
  } else if (extra) {
    captions = ball.deliveryType === 'wide'
      ? ['Out of reach.', 'Wide of the mark.']
      : ['Illegal delivery.', 'Bowl it again.'];
  } else if (boundary?.runs === 6) {
    captions = [boundary.shot.caption];
  } else if (boundary?.runs === 4) {
    captions = ['To the rope.', 'Four to the total.'];
  } else if (running) {
    captions = variant?.runs === 3
      ? [running.caption, 'A third stolen.']
      : [running.caption, variant?.runs === 1 ? 'Single taken.' : 'Two completed.'];
  } else if (ball?.runsDelta === 0) {
    const action = variant?.shot.id === 'play-miss' ? 'Beaten.' : 'Blocked.';
    captions = ['No run.', 'Score holds.', action];
  }

  return (
    <section className={'impact' + (boundary ? ' impact--boundary' : '')} aria-label="Last delivery" data-variant={variant?.shot.id}>
      <div className="impact__copy">
        <p className="impact__meta">{category}{total !== undefined ? ' / +' + total : ''}</p>
        <h2 className="impact__outcome">{title.replace(/\.$/, '')}</h2>
        {captions.length > 0 && (
          <DeliveryCaption key={playbackKey} options={captions} />
        )}
      </div>
      {variant?.runs === 4 || variant?.runs === 6 ? (
        <BoundaryArt key={playbackKey} variant={variant} animate={animate} />
      ) : variant ? (
        <MotionArt key={playbackKey} variant={variant} animate={animate} boundary={noBallRuns} />
      ) : null}
    </section>
  );
}
