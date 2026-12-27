import { formatOvers } from '../reducer';
import { computeBallsRemaining, computeCurrentRunRate, computeProjectedTotal, computeRequiredRunRate } from '../scoreboard-metrics';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { Scoreboard } from '../components/Scoreboard';
import type { BallRow, ScoreboardState } from '../types';
import { deliveryTitle } from './ImpactDelivery';

export interface DemoMatchContext {
  readonly battingTeam: string;
  readonly bowlingTeam: string;
  readonly toss: string;
  readonly target?: number;
  readonly result?: string;
}

function displayRate(value: number | null): string {
  return value === null ? 'Unavailable' : String(Math.trunc(value * 100) / 100);
}

export function DemoHero({ state, balls, context, onRetry }: {
  state: ScoreboardState;
  balls: readonly BallRow[];
  context: DemoMatchContext;
  onRetry: () => void;
}) {
  if (!state.hasSnapshot) return <Scoreboard state={state} onRetry={onRetry} />;

  const { runs, wickets, legalBalls } = state;
  const runRate = displayRate(computeCurrentRunRate(state));
  const remaining = computeBallsRemaining(state);
  const { target } = context;
  const chase = target !== undefined;
  const needed = chase ? Math.max(0, target - runs) : 0;
  const status = context.result ?? (chase
    ? context.battingTeam + ' need ' + needed + (needed === 1 ? ' run' : ' runs') + ' off ' + remaining + (remaining === 1 ? ' ball.' : ' balls.')
    : context.toss);
  const over = balls.at(-1)?.overLabel?.split('.')[0];
  const markers = over === undefined ? [] : balls.filter((ball) => ball.overLabel?.split('.')[0] === over);

  return (
    <section className="scoreboard redline-hero" aria-label="Scoreboard">
      <svg className="redline-hero__geometry" viewBox="0 0 220 220" fill="none" aria-hidden="true">
        <ellipse cx="110" cy="110" rx="103" ry="98" strokeWidth="2" />
        <ellipse cx="110" cy="110" rx="80" ry="75" strokeDasharray="5 5" />
        <rect x="96" y="60" width="28" height="100" />
        <path d="M85 74H135 M85 146H135" />
      </svg>
      <div className="redline-hero__ready" data-testid="scoreboard-ready">
        <div className="redline-hero__meta">
          <span>5-over cricket · Innings {state.innings ?? 1}</span>
          <ConnectionBadge connectionStatus={state.connectionStatus} loadStatus={state.loadStatus} lastConfirmedScore={runs + '/' + wickets} />
        </div>
        <div className="redline-hero__scoreline">
          <div>
            <strong>{context.battingTeam} <span>BAT</span> · {context.bowlingTeam}</strong>
            <p className="redline-hero__score tabular-nums" data-testid="score-value" aria-label={runs + ' runs for ' + wickets + (wickets === 1 ? ' wicket' : ' wickets')}>{runs}<span>/</span>{wickets}</p>
          </div>
          <div className="redline-hero__overs">
            <b className="tabular-nums" data-testid="overs-value">{formatOvers(legalBalls)}</b>
            <span>OF 5 OVERS</span>
          </div>
        </div>
        <dl className="redline-hero__metrics tabular-nums">
          {chase ? (
            <>
              <div><dt>Target</dt><dd data-testid="target-value">{target}</dd></div>
              <div><dt>Required RR</dt><dd data-testid="required-rr-value">{displayRate(computeRequiredRunRate(state, target))}</dd></div>
              <div><dt>Run rate</dt><dd data-testid="run-rate-value">{runRate}</dd></div>
            </>
          ) : (
            <>
              <div><dt>Run rate</dt><dd data-testid="run-rate-value">{runRate}</dd></div>
              <div><dt>Projected</dt><dd data-testid="projected-total-value">{computeProjectedTotal(state) ?? 'Unavailable'}</dd></div>
              <div><dt>Balls left</dt><dd data-testid="balls-remaining-value">{remaining}</dd></div>
            </>
          )}
        </dl>
        <p className="redline-hero__status">{status}</p>
        {markers.length > 0 && (
          <ul className="redline-hero__balls" aria-label="Over progression">
            {markers.map((ball) => (
              <li key={ball.seq} aria-label={deliveryTitle(ball)} data-boundary={ball.batRuns === 4 || ball.batRuns === 6 || (ball.deliveryType === 'legal' && (ball.runsDelta === 4 || ball.runsDelta === 6))}>
                {ball.wicketDelta ? 'W' : ball.deliveryType === 'wide' ? 'WD' : ball.deliveryType === 'no-ball' ? 'NB' : ball.runsDelta}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
