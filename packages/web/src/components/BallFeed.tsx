import { useLayoutEffect, useMemo, useRef } from 'react';
import type { CommentaryStreamProvider } from '../fan/aiFixtures';
import type { BallRow, Clock, ScoreboardState } from '../types';
import { InlineCommentaryNote, useCommentaryStreams } from './CommentaryPanel';

const inactiveCommentaryProvider: CommentaryStreamProvider = {
  qualifiesForAi() {
    return false;
  },
  getFallbackCommentary() {
    return '';
  },
  streamAiCommentary() {
    return () => {};
  },
};

const AUTO_FOLLOW_THRESHOLD_PX = 24;

export interface BallFeedProps {
  readonly state: ScoreboardState;
  readonly delayedCommentary?: boolean | undefined;
  readonly disableCommentary?: boolean | undefined;
  readonly showLatest?: boolean | undefined;
  readonly onOpenPredict?: (() => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly commentaryProvider?: CommentaryStreamProvider | undefined;
  readonly clock?: Clock | undefined;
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

function formatLatestOverLabel(overLabel?: string): string {
  if (overLabel === undefined || overLabel.trim().length === 0) {
    return '';
  }
  const cleaned = overLabel.trim().replace(/\s+(WD|NB)$/i, '');
  return `O.B ${cleaned}`;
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

export function getOverNumber(overLabel?: string): number | null {
  if (overLabel === undefined) {
    return null;
  }
  const match = /^(\d+)\./.exec(overLabel.trim());
  if (match === null || match[1] === undefined) {
    return null;
  }
  return Number.parseInt(match[1], 10) + 1;
}

interface ResolvedBall {
  readonly ball: BallRow;
  readonly overNumber: number | null;
  readonly displayOverLabel: string | undefined;
}

/**
 * Resolves per-ball over number and display `O.B` label.
 * When every ball carries `overLabel` (fixtures), explicit values pass straight
 * through. When `overLabel` is omitted on non-first balls of an over (DLOG-011
 * live frames), derives `O.B` by counting legal deliveries from the over's
 * opening marker (`O.0` or `O.1`).
 */
export function resolveBallsWithOverInfo(balls: readonly BallRow[]): ResolvedBall[] {
  let currentOverIndex: number | null = null;
  let legalInOver = 0;

  return balls.map((ball) => {
    if (ball.overLabel !== undefined) {
      const match = /^(\d+)\.(\d+)/.exec(ball.overLabel.trim());
      if (match !== null && match[1] !== undefined && match[2] !== undefined) {
        currentOverIndex = Number.parseInt(match[1], 10);
        legalInOver = Number.parseInt(match[2], 10);
      } else {
        currentOverIndex = null;
        legalInOver = 0;
      }
      return {
        ball,
        overNumber: currentOverIndex !== null ? currentOverIndex + 1 : null,
        displayOverLabel: ball.overLabel,
      };
    }

    if (currentOverIndex === null) {
      return {
        ball,
        overNumber: null,
        displayOverLabel: undefined,
      };
    }

    if (ball.deliveryType === 'legal') {
      legalInOver += 1;
      return {
        ball,
        overNumber: currentOverIndex + 1,
        displayOverLabel: `${currentOverIndex}.${legalInOver}`,
      };
    }

    const suffix = ball.deliveryType === 'wide' ? 'WD' : 'NB';
    return {
      ball,
      overNumber: currentOverIndex + 1,
      displayOverLabel: `${currentOverIndex}.${legalInOver} ${suffix}`,
    };
  });
}

/**
 * Returns only deliveries belonging to the latest delivery's over.
 * When the over advances, previous overs are dropped instead of accumulated.
 * Handles both per-ball explicit `overLabel` (fixtures) and first-ball-only
 * `overLabel` (DLOG-011 live backend frames).
 */
export function filterCurrentOverBalls(
  balls: readonly BallRow[],
): readonly BallRow[] {
  if (balls.length === 0) {
    return balls;
  }
  const resolved = resolveBallsWithOverInfo(balls);
  const latest = resolved[resolved.length - 1];
  const latestOverNumber = latest?.overNumber ?? null;
  if (latestOverNumber === null) {
    return balls;
  }
  return resolved
    .filter((entry) => entry.overNumber === latestOverNumber)
    .map((entry) => entry.ball);
}

export function isNearBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  thresholdPx = AUTO_FOLLOW_THRESHOLD_PX,
): boolean {
  if (scrollHeight <= clientHeight) {
    return true;
  }
  return scrollHeight - scrollTop - clientHeight <= thresholdPx;
}

export function BallFeed({
  state,
  delayedCommentary = false,
  disableCommentary = false,
  showLatest = true,
  onRetry,
  commentaryProvider,
  clock,
}: BallFeedProps) {
  const { loadStatus, hasSnapshot, balls, errorMessage } = state;
  const commentaryEnabled =
    disableCommentary !== true && commentaryProvider !== undefined;
  const activeCommentaryProvider =
    commentaryEnabled && commentaryProvider !== undefined
      ? commentaryProvider
      : inactiveCommentaryProvider;

  const resolvedCurrentOver = useMemo(() => {
    const resolved = resolveBallsWithOverInfo(balls);
    if (resolved.length === 0) {
      return resolved;
    }
    const latestOverNumber = resolved[resolved.length - 1]?.overNumber ?? null;
    if (latestOverNumber === null) {
      return resolved;
    }
    return resolved.filter((entry) => entry.overNumber === latestOverNumber);
  }, [balls]);
  const currentOverBalls = useMemo(
    () => resolvedCurrentOver.map((entry) => entry.ball),
    [resolvedCurrentOver],
  );
  const latestResolved =
    resolvedCurrentOver.length > 0
      ? resolvedCurrentOver[resolvedCurrentOver.length - 1]
      : undefined;
  const latestBall = latestResolved?.ball;
  const latestOverLabel = latestResolved?.displayOverLabel;
  const currentOverNumber = latestResolved?.overNumber ?? null;
  const latestSeq = latestBall?.seq;
  const latestToken = latestBall ? getEventToken(latestBall) : undefined;

  const emptyBalls = useMemo<readonly BallRow[]>(() => [], []);
  const streamStates = useCommentaryStreams(
    commentaryEnabled ? currentOverBalls : emptyBalls,
    activeCommentaryProvider,
    clock,
    delayedCommentary ? 'unavailable' : 'success',
  );

  const latestFallback =
    commentaryEnabled && latestBall !== undefined
      ? activeCommentaryProvider.getFallbackCommentary(latestBall)
      : undefined;
  const latestStream =
    latestBall !== undefined ? streamStates[latestBall.seq] : undefined;
  const latestAppended = latestStream?.appendedText ?? '';
  const totalAppendedLength = currentOverBalls.reduce(
    (sum, ball) => sum + (streamStates[ball.seq]?.appendedText.length ?? 0),
    0,
  );

  const listRef = useRef<HTMLOListElement | null>(null);
  const shouldAutoFollowRef = useRef<boolean>(true);
  const prevLatestSeqRef = useRef<number | null>(null);
  const prevOverNumberRef = useRef<number | null>(null);

  const handleListScroll = () => {
    const el = listRef.current;
    if (el === null) {
      return;
    }
    shouldAutoFollowRef.current = isNearBottom(
      el.scrollHeight,
      el.scrollTop,
      el.clientHeight,
    );
  };

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el === null || currentOverBalls.length === 0) {
      prevLatestSeqRef.current = null;
      prevOverNumberRef.current = null;
      shouldAutoFollowRef.current = true;
      return;
    }

    const isInitialRender = prevLatestSeqRef.current === null;
    const isNewOver = prevOverNumberRef.current !== currentOverNumber;
    const hasNewDelivery = latestSeq !== undefined && latestSeq !== prevLatestSeqRef.current;

    if (isInitialRender || isNewOver) {
      shouldAutoFollowRef.current = true;
      el.scrollTop = el.scrollHeight;
    } else if (hasNewDelivery && shouldAutoFollowRef.current) {
      el.scrollTop = el.scrollHeight;
    } else if (shouldAutoFollowRef.current && totalAppendedLength > 0) {
      el.scrollTop = el.scrollHeight;
    }

    prevLatestSeqRef.current = latestSeq ?? null;
    prevOverNumberRef.current = currentOverNumber;
  }, [currentOverBalls.length, currentOverNumber, latestSeq, totalAppendedLength]);

  return (
    <section className="live-feed" aria-label="Live feed">
      {!hasSnapshot && loadStatus === 'loading' ? (
        <section className="ledger" aria-label="Delivery history">
          <div className="ledger__head">
            <h3 className="ledger__title">Ball by ball</h3>
          </div>
          <div
            className="state-block"
            data-testid="feed-loading"
            aria-busy="true"
          >
            <p className="state-block__title">Loading deliveries…</p>
            <div aria-hidden="true" style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              <div className="skeleton skeleton--row" />
              <div className="skeleton skeleton--row" />
              <div className="skeleton skeleton--row" />
            </div>
          </div>
        </section>
      ) : null}

      {!hasSnapshot && loadStatus === 'error' ? (
        <section className="ledger" aria-label="Delivery history">
          <div className="ledger__head">
            <h3 className="ledger__title">Ball by ball</h3>
            <span className="ledger__meta">Unavailable</span>
          </div>
          <div className="state-block state-block--error" data-testid="feed-error">
            <h4 className="state-block__title">Live feed unavailable</h4>
            <p className="state-block__text">
              {errorMessage ?? 'Unable to load match snapshot.'}
            </p>
            {onRetry !== undefined ? (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={onRetry}
              >
                Retry feed
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {hasSnapshot && currentOverBalls.length === 0 ? (
        <section className="ledger" aria-label="Delivery history">
          <div className="ledger__head">
            <h3 className="ledger__title">Ball by ball</h3>
            <span className="ledger__meta">0 deliveries</span>
          </div>
          <div className="empty-block" data-testid="feed-empty">
            <h4 className="state-block__title">No deliveries yet</h4>
            <p className="state-block__text">
              Ball-by-ball updates for the current over will appear here once play begins.
            </p>
          </div>
        </section>
      ) : null}

      {hasSnapshot &&
      currentOverBalls.length > 0 &&
      latestBall !== undefined &&
      latestToken !== undefined ? (
        <>
          {showLatest && <section className="latest" aria-label="Latest delivery">
            <div className="latest__top">
              <h3 className="latest__title">Latest delivery</h3>
              <span className="latest__over tabular-nums">
                {formatLatestOverLabel(latestOverLabel)}
              </span>
            </div>
            <div className="latest__event">
              <span
                className={`event-token${latestToken.modifier ? ` ${latestToken.modifier}` : ''}`}
                aria-hidden="true"
              >
                {latestToken.text}
              </span>
              <strong
                className={`latest__delta tabular-nums${latestToken.modifier ? ` latest__delta--${latestToken.modifier.replace('event-token--', '')}` : ''}${latestBall.wicketDelta === 1 ? ' neg' : ''}`}
              >
                {getDeltaText(latestBall)}
              </strong>
              <div className="latest__copy">
                <strong className="latest__label">{latestBall.label}</strong>
                {latestFallback !== undefined ? (
                  <p
                    className="latest__commentary"
                    data-testid="latest-commentary"
                    data-ai-status={latestStream?.status ?? 'fallback-only'}
                  >
                    <span>{latestFallback}</span>
                    {latestAppended.length > 0 ? (
                      <span className="latest__commentary-ai">{latestAppended}</span>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </div>
          </section>}

          <section className="ledger" aria-label="Delivery history">
            <div className="ledger__head">
              <h3 className="ledger__title">
                {currentOverNumber !== null
                  ? `Over ${currentOverNumber}`
                  : 'Ball by ball'}
              </h3>
              <span className="ledger__meta">
                {commentaryEnabled ? 'First to latest · commentary inline' : 'First to latest'}
              </span>
            </div>
            <ol
              ref={listRef}
              className="ledger__list"
              data-testid="ball-list"
              tabIndex={0}
              aria-label="Current over deliveries"
              onScroll={handleListScroll}
            >
              {resolvedCurrentOver.map((entry, index) => {
                const { ball, displayOverLabel } = entry;
                const token = getEventToken(ball);
                const isLast = index === resolvedCurrentOver.length - 1;
                const fallbackText = commentaryEnabled
                  ? activeCommentaryProvider.getFallbackCommentary(ball)
                  : undefined;
                const streamState = streamStates[ball.seq];

                return (
                  <li
                    key={ball.seq}
                    className={`delivery${isLast ? ' delivery--last' : ''}`}
                    data-seq={ball.seq}
                  >
                    <div className="delivery__row">
                      <time className="delivery__over tabular-nums">
                        {displayOverLabel ?? ''}
                      </time>
                      <span
                        className={`event-token${token.modifier ? ` ${token.modifier}` : ''}`}
                        aria-hidden="true"
                      >
                        {token.text}
                      </span>
                      <div className="delivery__content">
                        <strong className="delivery__label">{ball.label}</strong>
                        {fallbackText !== undefined ? (
                          <InlineCommentaryNote
                            ball={ball}
                            fallbackText={fallbackText}
                            appendedText={streamState?.appendedText}
                            streamStatus={streamState?.status}
                          />
                        ) : null}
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
        </>
      ) : null}
    </section>
  );
}
