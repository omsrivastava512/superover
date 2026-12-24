import { getCommentaryForBall } from '../fan/aiFixtures';
import { NEXT_OVER_CONTEXT } from '../fan/predictionsFixtures';
import type { BallRow, ScoreboardState } from '../types';
import { InlineCommentaryNote } from './CommentaryPanel';

export interface BallFeedProps {
  readonly state: ScoreboardState;
  readonly delayedCommentary?: boolean | undefined;
  readonly onOpenPredict?: (() => void) | undefined;
}

interface EventToken {
  readonly text: string;
  readonly modifier: string;
}

function getDeltaText(ball: BallRow): string {
  if (ball.wicketDelta === 1) {
    return ball.runsDelta > 0 ? `${ball.runsDelta} + W` : 'W';
  }
  return `+${ball.runsDelta}`;
}

function getLatestDeltaText(ball: BallRow): string {
  if (ball.wicketDelta === 1) {
    return ball.runsDelta > 0 ? `+${ball.runsDelta} run · Wicket` : 'Wicket';
  }
  return ball.runsDelta === 1 ? '+1 run' : `+${ball.runsDelta} runs`;
}

function getEventToken(ball: BallRow): EventToken {
  if (ball.wicketDelta === 1) {
    return { text: 'W', modifier: 'event-token--wicket' };
  }
  if (ball.deliveryType === 'wide') {
    return { text: 'WD', modifier: 'event-token--extra' };
  }
  if (ball.deliveryType === 'no-ball') {
    return { text: 'NB', modifier: 'event-token--extra' };
  }
  if (ball.deliveryType !== 'legal') {
    return { text: 'EX', modifier: 'event-token--extra' };
  }
  if (ball.runsDelta >= 4) {
    return { text: String(ball.runsDelta), modifier: 'event-token--boundary' };
  }
  return { text: String(ball.runsDelta), modifier: '' };
}

function getOverNumber(overLabel?: string): number | null {
  if (overLabel === undefined) {
    return null;
  }
  const match = /^(\d+)\./.exec(overLabel.trim());
  if (match === null || match[1] === undefined) {
    return null;
  }
  return Number.parseInt(match[1], 10) + 1;
}

export function BallFeed({
  state,
  delayedCommentary = false,
  onOpenPredict,
}: BallFeedProps) {
  const { loadStatus, hasSnapshot, balls } = state;
  const latestBall = balls.length > 0 ? balls[balls.length - 1] : undefined;
  const latestSeq = latestBall?.seq;
  const latestToken = latestBall ? getEventToken(latestBall) : undefined;
  const latestCommentary =
    latestBall !== undefined
      ? getCommentaryForBall(
          latestBall.seq,
          delayedCommentary ? latestBall.seq : undefined,
        )
      : undefined;

  let previousOverNumber: number | null = null;

  return (
    <section className="live-feed" aria-label="Live feed">
      <div className="section-heading">
        <div>
          <h2 className="section-heading__title">Live Feed</h2>
          {hasSnapshot ? (
            <p className="section-heading__sub tabular-nums">
              {balls.length} {balls.length === 1 ? 'delivery' : 'deliveries'} · Scripted commentary
            </p>
          ) : null}
        </div>
      </div>

      {!hasSnapshot && loadStatus === 'loading' ? (
        <div className="card state-panel state-panel--loading" data-testid="feed-loading">
          <div className="skeleton skeleton--row" aria-hidden="true" />
          <div className="skeleton skeleton--row" aria-hidden="true" />
          <div className="skeleton skeleton--row" aria-hidden="true" />
          <p className="state-panel__text">Waiting for ball-by-ball timeline…</p>
        </div>
      ) : null}

      {!hasSnapshot && loadStatus === 'error' ? (
        <div className="card state-panel state-panel--error" data-testid="feed-error">
          <p className="state-panel__text">
            Live feed is unavailable until the match snapshot loads.
          </p>
        </div>
      ) : null}

      {hasSnapshot && balls.length === 0 ? (
        <div className="feed-grid">
          {onOpenPredict !== undefined ? (
            <aside
              className="feed-side"
              aria-label="Latest delivery and prediction status"
            >
              <button
                type="button"
                className="predict-link"
                onClick={onOpenPredict}
              >
                <span>
                  <strong>Predict Over {NEXT_OVER_CONTEXT.targetOver}</strong>
                  <small>Prediction open</small>
                </span>
                <span className="small-arrow" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M4 12h15m-6-6 6 6-6 6" />
                  </svg>
                </span>
              </button>
            </aside>
          ) : null}
          <div className="ledger card state-panel state-panel--empty" data-testid="feed-empty">
            <p className="state-panel__title">No deliveries yet</p>
            <p className="state-panel__text">
              Ball-by-ball updates will appear here in sequence order once play begins.
            </p>
          </div>
        </div>
      ) : null}

      {hasSnapshot && balls.length > 0 && latestBall !== undefined && latestToken !== undefined ? (
        <div className="feed-grid">
          <aside
            className="feed-side"
            aria-label="Latest delivery and prediction status"
          >
            <section className="latest" aria-label="Latest delivery">
              <div className="latest__top">
                <h3 className="latest__title">Latest delivery</h3>
                <span className="latest__over tabular-nums">
                  {latestBall.overLabel ?? `#${latestBall.seq}`}
                </span>
              </div>
              <div className="latest__event">
                <span
                  className={`event-token${latestToken.modifier ? ` ${latestToken.modifier}` : ''}`}
                  aria-hidden="true"
                >
                  {latestToken.text}
                </span>
                <strong className="latest__label">{latestBall.label}</strong>
                <span
                  className={`latest__delta tabular-nums${latestToken.modifier ? ` latest__delta--${latestToken.modifier.replace('event-token--', '')}` : ''}`}
                >
                  {getLatestDeltaText(latestBall)}
                </span>
              </div>
              {latestCommentary !== undefined ? (
                <p
                  className={`latest__commentary${latestCommentary.status === 'pending' ? ' latest__commentary--pending' : ''}`}
                >
                  {latestCommentary.text}
                </p>
              ) : null}
            </section>

            {onOpenPredict !== undefined ? (
              <button
                type="button"
                className="predict-link"
                onClick={onOpenPredict}
              >
                <span>
                  <strong>Predict Over {NEXT_OVER_CONTEXT.targetOver}</strong>
                  <small>Prediction open</small>
                </span>
                <span className="small-arrow" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M4 12h15m-6-6 6 6-6 6" />
                  </svg>
                </span>
              </button>
            ) : null}
          </aside>

          <section className="ledger" aria-label="Delivery history">
            <div className="ledger__head">
              <h3 className="ledger__title">Delivery history</h3>
              <span className="ledger__meta">First ball to latest</span>
            </div>
            <ol className="ledger__list" data-testid="ball-list">
              {balls.map((ball, index) => {
                const token = getEventToken(ball);
                const overNumber = getOverNumber(ball.overLabel);
                const showOverBreak =
                  overNumber !== null && overNumber !== previousOverNumber;
                if (overNumber !== null) {
                  previousOverNumber = overNumber;
                }
                const isLast = index === balls.length - 1;

                return (
                  <li
                    key={ball.seq}
                    className={`delivery${isLast ? ' delivery--last' : ''}`}
                    data-seq={ball.seq}
                  >
                    {showOverBreak ? (
                      <div className="over-break" aria-hidden="true">
                        Over {overNumber}
                      </div>
                    ) : null}
                    <div className="delivery__row">
                      <time className="delivery__over tabular-nums">
                        {ball.overLabel ?? `#${ball.seq}`}
                      </time>
                      <span
                        className={`event-token${token.modifier ? ` ${token.modifier}` : ''}`}
                        aria-hidden="true"
                      >
                        {token.text}
                      </span>
                      <div className="delivery__content">
                        <strong className="delivery__label">{ball.label}</strong>
                        <InlineCommentaryNote
                          seq={ball.seq}
                          delayed={delayedCommentary && ball.seq === latestSeq}
                        />
                      </div>
                      <span
                        className={`delivery__delta tabular-nums${token.modifier ? ` delivery__delta--${token.modifier.replace('event-token--', '')}` : ''}`}
                      >
                        {getDeltaText(ball)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      ) : null}
    </section>
  );
}
