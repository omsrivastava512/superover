import { useState } from 'react';
import { getCommentaryForBall } from '../fan/aiFixtures';
import type { BallRow } from '../types';
import '../styles/ai.css';

export interface CommentaryPanelProps {
  readonly balls: readonly BallRow[];
  readonly delayed?: boolean | undefined;
  readonly delayedSeq?: number | undefined;
  readonly onDelayedToggle?: ((delayed: boolean) => void) | undefined;
}

export interface InlineCommentaryNoteProps {
  readonly seq: number;
  readonly delayed: boolean;
}

export function InlineCommentaryNote({ seq, delayed }: InlineCommentaryNoteProps) {
  const entry = getCommentaryForBall(seq, delayed ? seq : undefined);
  const isPending = entry.status === 'pending';

  return (
    <p
      className={
        isPending
          ? 'inline-commentary-note inline-commentary-note--pending'
          : 'inline-commentary-note'
      }
      data-testid={`inline-commentary-${seq}`}
    >
      <span className="inline-commentary-note__label">
        {isPending ? 'Pending:' : 'Sample AI:'}
      </span>{' '}
      {entry.text}
    </p>
  );
}

export function CommentaryPanel({
  balls,
  delayed,
  delayedSeq,
  onDelayedToggle,
}: CommentaryPanelProps) {
  const [internalDelayed, setInternalDelayed] = useState(false);

  const isControlled = delayed !== undefined;
  const isDelayed = isControlled ? delayed : internalDelayed;

  const latestBall = balls.length > 0 ? balls[balls.length - 1] : undefined;
  const targetDelayedSeq = isDelayed ? (delayedSeq ?? latestBall?.seq) : undefined;

  function handleToggle(): void {
    const nextDelayed = !isDelayed;
    if (!isControlled) {
      setInternalDelayed(nextDelayed);
    }
    onDelayedToggle?.(nextDelayed);
  }

  return (
    <section
      className="card ai-panel commentary-panel"
      aria-label="Sample AI commentary"
    >
      <div className="card__header ai-panel__header">
        <div className="ai-panel__title-group">
          <h2 className="card__title">Sample AI Commentary (Demo)</h2>
          <span className="ai-badge ai-badge--demo">Demo fixture</span>
        </div>
        <button
          type="button"
          className="btn btn--secondary ai-panel__toggle"
          aria-pressed={isDelayed}
          disabled={balls.length === 0}
          onClick={handleToggle}
        >
          {isDelayed ? 'Show all commentary' : 'Simulate delayed line'}
        </button>
      </div>

      <p className="ai-panel__disclosure">
        Scripted sample lines grounded in the demo match fixture (no live LLM calls;
        provider and grounding policies A01–A12 remain open).
      </p>

      {balls.length === 0 ? (
        <div
          className="state-panel state-panel--empty"
          data-testid="commentary-empty"
        >
          <p className="state-panel__title">No commentary yet</p>
          <p className="state-panel__text">
            Sample commentary lines will appear alongside deliveries once play begins.
          </p>
        </div>
      ) : (
        <ol className="commentary-list" data-testid="commentary-list">
          {balls.map((ball) => {
            const entry = getCommentaryForBall(ball.seq, targetDelayedSeq);
            const isPending = entry.status === 'pending';

            return (
              <li
                key={ball.seq}
                className={
                  isPending
                    ? 'commentary-item commentary-item--pending'
                    : 'commentary-item'
                }
                data-seq={ball.seq}
                data-status={entry.status}
              >
                <div className="commentary-item__meta">
                  <span className="commentary-item__seq tabular-nums">
                    Seq {ball.seq}
                  </span>
                  <span className="commentary-item__over tabular-nums">
                    {ball.overLabel ?? `#${ball.seq}`}
                  </span>
                  <span className="commentary-item__delivery">{ball.label}</span>
                  {isPending ? (
                    <span className="ai-badge ai-badge--pending">Pending</span>
                  ) : null}
                </div>
                <p className="commentary-item__text">{entry.text}</p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
