import { formatOvers, formatRunRate } from '../reducer';
import type { ScoreboardState } from '../types';
import { ConnectionBadge } from './ConnectionBadge';

export interface ScoreboardProps {
  readonly state: ScoreboardState;
  readonly onRetry: () => void;
}

export function Scoreboard({ state, onRetry }: ScoreboardProps) {
  const {
    matchId,
    innings,
    loadStatus,
    hasSnapshot,
    runs,
    wickets,
    legalBalls,
    errorMessage,
    connectionStatus,
  } = state;

  const matchTitle =
    matchId !== null ? (matchId === 'demo' ? 'Demo Match' : matchId) : 'Demo Match';
  const inningsNumber = innings ?? 1;

  return (
    <section className="scoreboard" aria-label="Scoreboard">
      <div className="scoreboard__crease" aria-hidden="true">
        <i />
        <b />
      </div>

      <div className="scoreboard__top">
        <span className="scoreboard__match">
          <strong>{matchTitle}</strong>
          <span className="scoreboard__dot" aria-hidden="true">
            ·
          </span>
          Innings {inningsNumber}
        </span>
        <ConnectionBadge
          connectionStatus={connectionStatus}
          loadStatus={loadStatus}
          lastConfirmedScore={hasSnapshot ? `${runs}/${wickets}` : undefined}
        />
      </div>

      {!hasSnapshot && loadStatus === 'loading' ? (
        <div
          className="scoreboard__state scoreboard__state--loading"
          data-testid="scoreboard-loading"
          aria-busy="true"
        >
          <div className="scoreboard__skeleton scoreboard__skeleton--score" aria-hidden="true" />
          <div className="scoreboard__skeleton scoreboard__skeleton--meta" aria-hidden="true" />
          <p className="sr-only">Loading match snapshot…</p>
        </div>
      ) : null}

      {!hasSnapshot && loadStatus === 'error' ? (
        <div
          className="scoreboard__state scoreboard__state--error"
          data-testid="scoreboard-error"
        >
          <div className="scoreboard__error-head">
            <h2 className="scoreboard__state-title">Unable to load match</h2>
            <button
              type="button"
              className="scoreboard__retry"
              aria-label="Retry"
              onClick={onRetry}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M20 12a8 8 0 1 1-2.2-5.5" />
                <path d="M20 5v5h-5" />
              </svg>
            </button>
          </div>
          <p className="scoreboard__state-text">
            {errorMessage ?? 'Unable to load match snapshot.'}
          </p>
        </div>
      ) : null}

      {hasSnapshot ? (
        <div className="scoreboard__body" data-testid="scoreboard-ready">
          <div className="scoreboard__main">
            <p
              className="scoreboard__score tabular-nums"
              data-testid="score-value"
              aria-label={`${runs} runs for ${wickets} ${wickets === 1 ? 'wicket' : 'wickets'}`}
            >
              {runs}
              <span>/</span>
              {wickets}
            </p>

            <dl className="scoreboard__metrics">
              <div className="metric">
                <dt className="metric__label">Overs</dt>
                <dd className="metric__value tabular-nums" data-testid="overs-value">
                  {formatOvers(legalBalls)}
                </dd>
              </div>
              <div className="metric">
                <dt className="metric__label">Run rate</dt>
                <dd className="metric__value tabular-nums" data-testid="run-rate-value">
                  {formatRunRate(runs, legalBalls)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}
    </section>
  );
}
