import { formatOvers, formatRunRate } from '../reducer';
import type { BallRow, ScoreboardState } from '../types';
import { ConnectionBadge } from './ConnectionBadge';
import {
  computeBallsRemaining,
  computeCurrentRunRate,
  computeProjectedTotal,
  computeRequiredRunRate,
} from '../scoreboard-metrics';
import { deliveryTitle } from './ImpactDelivery';

export interface MatchHeroContext {
  readonly battingTeam?: string;
  readonly bowlingTeam?: string;
  readonly toss?: string;
  readonly target?: number;
  readonly result?: string;
}

export interface ScoreboardProps {
  readonly state: ScoreboardState;
  readonly onRetry: () => void;
  readonly balls?: readonly BallRow[];
  readonly context?: MatchHeroContext;
}

function displayRate(value: number | null): string {
  return value === null ? 'Unavailable' : String(Math.trunc(value * 100) / 100);
}

export function Scoreboard({ state, onRetry, balls, context }: ScoreboardProps) {
  const {
    matchId,
    innings,
    loadStatus,
    hasSnapshot,
    runs,
    wickets,
    legalBalls,
    connectionStatus,
  } = state;

  const matchTitle = matchId !== null && matchId !== 'demo' ? matchId : 'Match';
  const inningsNumber = innings ?? 1;
  const remaining = computeBallsRemaining(state);
  const target = context?.target ?? state.target;
  const chase = target !== undefined || inningsNumber === 2;
  const isDemoContext = context !== undefined;
  const needed = target !== undefined ? Math.max(0, target - runs) : 0;
  const status = context?.result ?? (target !== undefined
    ? (context?.battingTeam ?? matchTitle) + ' need ' + needed + (needed === 1 ? ' run' : ' runs') + ' off ' + remaining + (remaining === 1 ? ' ball.' : ' balls.')
    : context?.toss);
  const visibleBalls = balls ?? state.balls;
  let currentOver: string | undefined;
  for (let i = visibleBalls.length - 1; i >= 0; i -= 1) {
    const label = visibleBalls[i]?.overLabel;
    if (label !== undefined) {
      currentOver = label.split('.')[0];
      break;
    }
  }
  let activeOver: string | undefined;
  const markers = currentOver === undefined
    ? []
    : visibleBalls.filter((ball) => {
        if (ball.overLabel !== undefined) {
          activeOver = ball.overLabel.split('.')[0];
        }
        return activeOver === currentOver;
      });
  const runRateText = isDemoContext
    ? displayRate(computeCurrentRunRate(state))
    : formatRunRate(runs, legalBalls);
  const projectedTotal = computeProjectedTotal(state);
  const requiredRateText = target !== undefined
    ? displayRate(computeRequiredRunRate(state, target))
    : 'Unavailable';

  return (
    <section className="scoreboard redline-hero" aria-label="Scoreboard">
      <svg className="redline-hero__geometry" viewBox="0 0 220 220" fill="none" aria-hidden="true">
        <ellipse cx="110" cy="110" rx="103" ry="98" strokeWidth="2" />
        <ellipse cx="110" cy="110" rx="80" ry="75" strokeDasharray="5 5" />
        <rect x="96" y="60" width="28" height="100" />
        <path d="M85 74H135 M85 146H135" />
      </svg>

      <div className="redline-hero__ready" data-testid={hasSnapshot ? 'scoreboard-ready' : undefined}>
        <div className="redline-hero__meta">
          <span>
            5-over cricket · Innings {inningsNumber}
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
          </div>
        ) : null}

        {hasSnapshot ? (
          <>
            <div className="redline-hero__scoreline">
              <div>
                {context?.battingTeam ? (
                  <strong>{context.battingTeam} <span>BAT</span>{context.bowlingTeam ? ` · ${context.bowlingTeam}` : ''}</strong>
                ) : (
                  <strong>{matchTitle}</strong>
                )}
                <p
                  className="redline-hero__score tabular-nums"
                  data-testid="score-value"
                  aria-label={`${runs} runs for ${wickets} ${wickets === 1 ? 'wicket' : 'wickets'}`}
                >
                  {runs}<span>/</span>{wickets}
                </p>
              </div>
              <div className="redline-hero__overs">
                <b className="tabular-nums" data-testid="overs-value">{formatOvers(legalBalls)}</b>
                <span>OF 5 OVERS</span>
              </div>
            </div>

            <dl className="redline-hero__metrics tabular-nums">
              {chase ? (
                <>
                  <div>
                    <dt>Target</dt>
                    <dd data-testid="target-value">{target !== undefined ? target : 'Unavailable'}</dd>
                  </div>
                  <div>
                    <dt>Required RR</dt>
                    <dd data-testid="required-rr-value">{requiredRateText}</dd>
                  </div>
                  <div>
                    <dt>Run rate</dt>
                    <dd data-testid="run-rate-value">{runRateText}</dd>
                  </div>
                  {!isDemoContext && (
                    <div>
                      <dt>Balls left</dt>
                      <dd data-testid="balls-remaining-value">{remaining}</dd>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <dt>Run rate</dt>
                    <dd data-testid="run-rate-value">{runRateText}</dd>
                  </div>
                  <div>
                    <dt>Projected</dt>
                    <dd data-testid="projected-total-value">{projectedTotal ?? 'Unavailable'}</dd>
                  </div>
                  <div>
                    <dt>Balls left</dt>
                    <dd data-testid="balls-remaining-value">{remaining}</dd>
                  </div>
                </>
              )}
            </dl>

            {status && <p className="redline-hero__status">{status}</p>}

            {markers.length > 0 && (
              <ul className="redline-hero__balls" aria-label="Over progression">
                {markers.map((ball) => (
                  <li
                    key={ball.seq}
                    aria-label={deliveryTitle(ball)}
                    data-boundary={ball.batRuns === 4 || ball.batRuns === 6 || (ball.deliveryType === 'legal' && (ball.runsDelta === 4 || ball.runsDelta === 6))}
                  >
                    {ball.wicketDelta ? 'W' : ball.deliveryType === 'wide' ? 'WD' : ball.deliveryType === 'no-ball' ? 'NB' : ball.runsDelta}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
