import { useEffect, useRef, useState } from 'react';
import {
  fixtureCommentaryProvider,
  type CommentaryStreamProvider,
  type CommentaryStreamStatus,
} from '../fan/aiFixtures';
import type { BallRow, Clock } from '../types';
import '../styles/ai.css';

export interface CommentaryStreamState {
  readonly appendedText: string;
  readonly status: CommentaryStreamStatus;
}

const defaultBrowserClock: Clock = {
  setTimeout(callback, delayMs) {
    return window.setTimeout(callback, delayMs);
  },
  clearTimeout(handle) {
    window.clearTimeout(handle as number);
  },
};

export function useCommentaryStreams(
  balls: readonly BallRow[],
  provider: CommentaryStreamProvider = fixtureCommentaryProvider,
  clock: Clock = defaultBrowserClock,
  simulateOutcome: 'success' | 'failed' | 'timeout' | 'unavailable' = 'success',
  targetSeq?: number | undefined,
): Readonly<Record<number, CommentaryStreamState>> {
  const [streams, setStreams] = useState<Record<number, CommentaryStreamState>>({});
  const activeRef = useRef<Map<number, { key: string; cancel: () => void }>>(new Map());
  const providerRef = useRef(provider);
  const clockRef = useRef(clock);
  providerRef.current = provider;
  clockRef.current = clock;

  useEffect(() => {
    const active = activeRef.current;
    const currentSeqs = new Set(balls.map((ball) => ball.seq));

    // Cancel streams and prune cached state for balls no longer displayed (e.g. over reset).
    let pruned = false;
    for (const [seq, entry] of active.entries()) {
      if (!currentSeqs.has(seq)) {
        entry.cancel();
        active.delete(seq);
        pruned = true;
      }
    }
    if (pruned) {
      setStreams((prev) => {
        let changed = false;
        const next: Record<number, CommentaryStreamState> = {};
        for (const [key, value] of Object.entries(prev)) {
          if (currentSeqs.has(Number(key))) {
            next[Number(key)] = value;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }

    for (const ball of balls) {
      if (!provider.qualifiesForAi(ball)) {
        const existing = active.get(ball.seq);
        if (existing !== undefined) {
          existing.cancel();
          active.delete(ball.seq);
        }
        continue;
      }

      const ballOutcome =
        targetSeq !== undefined && ball.seq !== targetSeq
          ? 'success'
          : simulateOutcome;
      const streamKey = `${ball.seq}:${ballOutcome}`;
      const existing = active.get(ball.seq);
      if (existing !== undefined && existing.key === streamKey) {
        continue;
      }

      if (existing !== undefined) {
        existing.cancel();
        active.delete(ball.seq);
      }

      setStreams((prev) => ({
        ...prev,
        [ball.seq]: {
          appendedText: '',
          status: ballOutcome === 'success' ? 'streaming' : 'fallback-only',
        },
      }));

      const cancel = provider.streamAiCommentary(
        ball,
        (event) => {
          if (event.kind === 'chunk') {
            setStreams((prev) => {
              const current = prev[ball.seq];
              return {
                ...prev,
                [ball.seq]: {
                  appendedText: `${current?.appendedText ?? ''}${event.text}`,
                  status: 'streaming',
                },
              };
            });
            return;
          }

          if (event.kind === 'complete') {
            setStreams((prev) => {
              const current = prev[ball.seq];
              return {
                ...prev,
                [ball.seq]: {
                  appendedText: current?.appendedText ?? '',
                  status: 'complete',
                },
              };
            });
            return;
          }

          setStreams((prev) => {
            const current = prev[ball.seq];
            return {
              ...prev,
              [ball.seq]: {
                appendedText: current?.appendedText ?? '',
                status: 'failed',
              },
            };
          });
        },
        {
          clock: clockRef.current,
          seed: ball.seq,
          simulateOutcome: ballOutcome,
        },
      );

      active.set(ball.seq, { key: streamKey, cancel });
    }
  }, [balls, provider, simulateOutcome, targetSeq]);

  useEffect(() => {
    const active = activeRef.current;
    return () => {
      for (const entry of active.values()) {
        entry.cancel();
      }
      active.clear();
    };
  }, [provider]);

  return streams;
}

export interface CommentaryPanelProps {
  readonly balls: readonly BallRow[];
  readonly delayed?: boolean | undefined;
  readonly delayedSeq?: number | undefined;
  readonly onDelayedToggle?: ((delayed: boolean) => void) | undefined;
  readonly commentaryProvider?: CommentaryStreamProvider | undefined;
  readonly clock?: Clock | undefined;
}

export interface InlineCommentaryNoteProps {
  readonly ball: BallRow;
  readonly fallbackText: string;
  readonly appendedText?: string | undefined;
  readonly streamStatus?: CommentaryStreamStatus | undefined;
}

export function InlineCommentaryNote({
  ball,
  fallbackText,
  appendedText = '',
  streamStatus = 'fallback-only',
}: InlineCommentaryNoteProps) {
  return (
    <p
      className="inline-commentary-note"
      data-testid={`inline-commentary-${ball.seq}`}
      data-ai-status={streamStatus}
    >
      <span>{fallbackText}</span>
      {appendedText.length > 0 ? (
        <span className="inline-commentary-note__ai">{appendedText}</span>
      ) : null}
    </p>
  );
}

export function CommentaryPanel({
  balls,
  delayed,
  delayedSeq,
  onDelayedToggle,
  commentaryProvider = fixtureCommentaryProvider,
  clock,
}: CommentaryPanelProps) {
  const [internalUnavailable, setInternalUnavailable] = useState(false);

  const isControlled = delayed !== undefined;
  const simulateUnavailable = isControlled ? delayed : internalUnavailable;

  const streamStates = useCommentaryStreams(
    balls,
    commentaryProvider,
    clock,
    simulateUnavailable ? 'unavailable' : 'success',
    delayedSeq,
  );

  function handleToggle(): void {
    const nextValue = !simulateUnavailable;
    if (!isControlled) {
      setInternalUnavailable(nextValue);
    }
    onDelayedToggle?.(nextValue);
  }

  return (
    <section
      className="card ai-panel commentary-panel"
      aria-label="Commentary"
    >
      <div className="card__header ai-panel__header">
        <div className="ai-panel__title-group">
          <h2 className="card__title">Ball Commentary (Demo)</h2>
          <span className="ai-badge ai-badge--demo">Demo fixture</span>
        </div>
        <button
          type="button"
          className="btn btn--secondary ai-panel__toggle"
          aria-pressed={simulateUnavailable}
          disabled={balls.length === 0}
          onClick={handleToggle}
        >
          {simulateUnavailable ? 'Restore AI stream' : 'Simulate AI unavailable'}
        </button>
      </div>

      <p className="ai-panel__disclosure">
        Pre-generated fallback lines appear immediately. Qualifying events
        (wickets and boundaries) append fixture-driven AI commentary progressively
        without replacing the fallback (no live LLM calls; policies A01-A12 remain
        open).
      </p>

      {balls.length === 0 ? (
        <div
          className="state-panel state-panel--empty"
          data-testid="commentary-empty"
        >
          <p className="state-panel__title">No commentary yet</p>
          <p className="state-panel__text">
            Commentary lines will appear alongside deliveries once play begins.
          </p>
        </div>
      ) : (
        <ol className="commentary-list" data-testid="commentary-list">
          {balls.map((ball) => {
            const fallbackText = commentaryProvider.getFallbackCommentary(ball);
            const streamState = streamStates[ball.seq];
            const showFallbackOnly =
              delayedSeq !== undefined && simulateUnavailable && ball.seq === delayedSeq;
            const appendedText = showFallbackOnly
              ? ''
              : (streamState?.appendedText ?? '');
            const status: CommentaryStreamStatus = showFallbackOnly
              ? 'fallback-only'
              : (streamState?.status ?? 'fallback-only');

            return (
              <li
                key={ball.seq}
                className="commentary-item"
                data-seq={ball.seq}
                data-status="ready"
                data-ai-status={status}
              >
                <div className="commentary-item__meta">
                  <span className="commentary-item__over tabular-nums">
                    {ball.overLabel ?? 'O.B'}
                  </span>
                  <span className="commentary-item__delivery">{ball.label}</span>
                </div>
                <p className="commentary-item__text">
                  <span>{fallbackText}</span>
                  {appendedText.length > 0 ? (
                    <span className="commentary-item__ai">{appendedText}</span>
                  ) : null}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
