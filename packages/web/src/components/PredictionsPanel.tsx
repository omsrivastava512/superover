import { type ReactNode, useState } from 'react';
import {
  LEADERBOARD_FIXTURE_EMPTY,
  LEADERBOARD_FIXTURE_POPULATED,
  LEADERBOARD_POLICY_NOTE,
  NEXT_OVER_CONTEXT,
  PREDICTION_BUCKETS,
  PREDICTION_STATE_OPTIONS,
  type LeaderboardView,
  type PredictionBucket,
  type PredictionState,
} from '../fan/predictionsFixtures';
import '../styles/predictions.css';

export interface PredictionsPanelProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly onRequestAuth: () => void;
  /** 1-based over currently in progress (e.g. 2 during 1.2 overs -> target Over 3). */
  readonly currentOver?: number | undefined;
  readonly matchId?: string | undefined;
  /** Optional live timeline controls passed from App so Predict renders one disclosure. */
  readonly demoTimelineSlot?: ReactNode | undefined;
}

const DEFAULT_DEMO_BUCKET: PredictionBucket = '6-10';

interface StatusMeta {
  readonly label: string;
  readonly modifier: string;
}

function getStatusMeta(state: PredictionState): StatusMeta {
  switch (state) {
    case 'open':
      return { label: 'Open', modifier: 'prediction-status--open' };
    case 'selected':
      return { label: 'Ready to submit', modifier: 'prediction-status--selected' };
    case 'submitting':
      return { label: 'Submitting', modifier: 'prediction-status--submitting' };
    case 'submitted':
      return { label: 'Submitted', modifier: 'prediction-status--submitted' };
    case 'locked':
      return { label: 'Locked', modifier: 'prediction-status--locked' };
    case 'rejected':
      return { label: 'Rejected', modifier: 'prediction-status--rejected' };
  }
}

function getBucketLabel(bucket: PredictionBucket | null): string {
  const match = PREDICTION_BUCKETS.find((option) => option.value === bucket);
  return match ? match.label : 'None selected';
}

export function PredictionsPanel({
  isSignedIn,
  fanName,
  onRequestAuth,
  currentOver,
  matchId,
  demoTimelineSlot,
}: PredictionsPanelProps) {
  const [predictionState, setPredictionState] = useState<PredictionState>('open');
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [leaderboardView, setLeaderboardView] = useState<LeaderboardView>('populated');

  const targetOver =
    currentOver !== undefined
      ? Math.floor(currentOver) + 1
      : NEXT_OVER_CONTEXT.targetOver;

  const statusMeta = getStatusMeta(predictionState);
  const inputsDisabled =
    predictionState === 'submitting' ||
    predictionState === 'submitted' ||
    predictionState === 'locked';

  const canSubmit =
    isSignedIn && predictionState === 'selected' && selectedBucket !== null;

  const leaderboardRows =
    leaderboardView === 'populated'
      ? LEADERBOARD_FIXTURE_POPULATED
      : LEADERBOARD_FIXTURE_EMPTY;

  const handleSelectScenario = (nextState: PredictionState) => {
    setPredictionState(nextState);

    if (nextState === 'open') {
      setSelectedBucket(null);
      return;
    }

    if (selectedBucket === null) {
      setSelectedBucket(DEFAULT_DEMO_BUCKET);
    }
  };

  const handleBucketChange = (bucket: PredictionBucket) => {
    if (inputsDisabled) {
      return;
    }
    setSelectedBucket(bucket);
    setPredictionState('selected');
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setPredictionState('submitted');
  };

  return (
    <div className="predict-view" data-testid="predictions-panel">
      <div className="section-heading">
        <div>
          <h2 className="section-heading__title">Predict</h2>
          <p className="section-heading__sub tabular-nums">
            Innings {NEXT_OVER_CONTEXT.innings} · Target: Over {targetOver}
            {matchId ? ` · Match ${matchId}` : ''}
          </p>
        </div>
      </div>

      <div className="predict-grid">
        <section className="pick" aria-label="Next-over prediction">
          <div className="pick__head">
            <h3 className="pick__title">Runs in Over {targetOver}</h3>
            <span
              className={`prediction-status ${statusMeta.modifier}`}
              data-testid="prediction-status-badge"
            >
              <span>{statusMeta.label}</span>
            </span>
          </div>

          <form className="pick__form" onSubmit={handleSubmit} noValidate>
            <fieldset className="pred-buckets" disabled={inputsDisabled}>
              <legend className="sr-only">Predict runs in Over {targetOver}</legend>
              <div className="bucket-grid">
                {PREDICTION_BUCKETS.map((bucket) => {
                  const isChecked = selectedBucket === bucket.value;
                  const stateModifier =
                    isChecked && predictionState === 'submitted'
                      ? ' bucket--accepted'
                      : isChecked && predictionState === 'submitting'
                        ? ' bucket--submitting'
                        : '';
                  return (
                    <label
                      key={bucket.value}
                      className={`bucket${isChecked ? ' bucket--selected' : ''}${inputsDisabled ? ' bucket--disabled' : ''}${stateModifier}`}
                    >
                      <input
                        type="radio"
                        name="prediction-bucket"
                        value={bucket.value}
                        checked={isChecked}
                        onChange={() => handleBucketChange(bucket.value)}
                        className="bucket__input"
                      />
                      <span className="bucket__text tabular-nums">
                        <b>{bucket.shortLabel}</b>{' '}
                        <small>runs</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {predictionState === 'open' ? (
              <p className="pick-feedback" aria-live="polite">
                {isSignedIn
                  ? 'Choose a range to prepare your prediction.'
                  : 'Choose a range. Sign in to submit your pick.'}
              </p>
            ) : null}

            {predictionState === 'selected' ? (
              <p className="pick-feedback pick-feedback--selected" aria-live="polite">
                Selected: <strong>{getBucketLabel(selectedBucket)}</strong>.{' '}
                {isSignedIn
                  ? 'Submit to lock in your pick.'
                  : 'Sign in to submit your pick.'}
              </p>
            ) : null}

            {predictionState === 'submitting' ? (
              <p
                className="pick-feedback pick-feedback--submitting"
                role="status"
                aria-live="polite"
                data-testid="prediction-submitting"
              >
                Submitting prediction…
              </p>
            ) : null}

            {predictionState === 'submitted' ? (
              <div
                className="pick-feedback pick-feedback--submitted"
                role="status"
                aria-live="polite"
                data-testid="prediction-submitted"
              >
                Accepted pick: <strong>{getBucketLabel(selectedBucket)}</strong>. Your
                pick for Over {targetOver} is final.
              </div>
            ) : null}

            {predictionState === 'locked' ? (
              <div
                className="pick-feedback pick-feedback--locked"
                role="status"
                aria-live="polite"
                data-testid="prediction-locked"
              >
                Over {targetOver} has started. Picks lock on the first delivery,
                including a wide or no-ball.
              </div>
            ) : null}

            {predictionState === 'rejected' ? (
              <div
                className="pick-feedback pick-feedback--rejected"
                role="alert"
                data-testid="prediction-rejected"
              >
                Prediction rejected — conflict or duplicate pick already recorded. No
                pick was changed.
              </div>
            ) : null}

            <div className="pick-actions">
              {!isSignedIn ? (
                <span className="pick-actions__guest" data-testid="guest-prompt">
                  <button
                    type="button"
                    className="btn btn--action"
                    onClick={onRequestAuth}
                  >
                    {predictionState === 'locked' ? 'Sign in' : 'Sign in to predict'}
                  </button>
                </span>
              ) : null}
              <button
                type="submit"
                className="btn btn--action"
                disabled={!canSubmit}
              >
                {predictionState === 'submitting'
                  ? 'Submitting prediction…'
                  : predictionState === 'submitted'
                    ? 'Prediction submitted'
                    : predictionState === 'locked'
                      ? 'Prediction closed'
                      : 'Submit prediction'}
              </button>
            </div>
          </form>

          <details className="rules">
            <summary>
              <span>Prediction rules</span>
            </summary>
            <ul className="rules__list">
              <li>
                Locks on the first delivery of Over {targetOver}, including a wide or
                no-ball.
              </li>
              <li>One pick per fan per over. Once accepted, your pick is final.</li>
              <li>
                An exact match earns 10 points. Points for a neighboring range are
                undecided.
              </li>
            </ul>
          </details>
          <p className="lock-rule">
            Locks on the first delivery, including a wide or no-ball. Accepted picks
            are final.
          </p>
        </section>

        <section className="leaderboard" aria-label="Leaderboard">
          <div className="leaderboard__head">
            <h3 className="leaderboard__title">Leaderboard</h3>
            <p className="leaderboard__sub">Demo match standings</p>
          </div>

          {leaderboardView === 'empty' || leaderboardRows.length === 0 ? (
            <div
              className="standings-empty"
              data-testid="leaderboard-empty"
            >
              <strong>No rankings yet</strong>
              <p>
                Standings will appear once predictions for a completed over are
                settled.
              </p>
            </div>
          ) : (
            <div className="leaderboard-table-wrap">
              <table className="leaderboard-table" data-testid="leaderboard-table">
                <caption className="sr-only">
                  Demo match leaderboard (supplied fixture ranks and points)
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="leaderboard-table__rank">
                      Rank
                    </th>
                    <th scope="col" className="leaderboard-table__fan">
                      Fan
                    </th>
                    <th scope="col" className="leaderboard-table__points">
                      Points
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboardRows.map((entry) => {
                    const isYou = isSignedIn && entry.isCurrentFan === true;
                    const displayName = isYou && fanName ? fanName : entry.fanName;
                    return (
                      <tr
                        key={`${entry.rank}-${entry.fanName}`}
                        className={
                          isYou ? 'leaderboard-table__row--current' : undefined
                        }
                      >
                        <td className="leaderboard-table__rank tabular-nums">
                          {entry.rank}
                        </td>
                        <td className="leaderboard-table__fan">
                          <span className="leaderboard-fan-name">{displayName}</span>
                          {isYou ? (
                            <span className="leaderboard-you-marker"> (You)</span>
                          ) : null}
                        </td>
                        <td className="leaderboard-table__points tabular-nums">
                          {entry.points}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <details className="demo">
        <summary>
          <span>Demo tools &amp; registry notes</span>
        </summary>
        <div className="demo__body">
          {demoTimelineSlot}

          <div className="demo__section">
            <h3 className="demo__heading">Fixture states</h3>
            <div
              className="demo__group"
              role="group"
              aria-label="Demo prediction states"
            >
              <span className="demo__label">Prediction state</span>
              <div className="demo__actions">
                {PREDICTION_STATE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`btn btn--secondary demo__btn${predictionState === option.value ? ' demo__btn--active' : ''}`}
                    aria-pressed={predictionState === option.value}
                    onClick={() => handleSelectScenario(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="demo__group" role="group" aria-label="Leaderboard view">
              <span className="demo__label">Leaderboard view</span>
              <div className="demo__actions">
                <button
                  type="button"
                  className={`btn btn--secondary demo__btn${leaderboardView === 'populated' ? ' demo__btn--active' : ''}`}
                  aria-pressed={leaderboardView === 'populated'}
                  onClick={() => setLeaderboardView('populated')}
                >
                  Populated
                </button>
                <button
                  type="button"
                  className={`btn btn--secondary demo__btn${leaderboardView === 'empty' ? ' demo__btn--active' : ''}`}
                  aria-pressed={leaderboardView === 'empty'}
                  onClick={() => setLeaderboardView('empty')}
                >
                  Empty
                </button>
              </div>
            </div>
          </div>

          <div className="demo__registry">
            <h3 className="demo__heading">Registry notes</h3>
            <p className="demo__note" data-testid="demo-fixture-banner">
              <strong>Demo / synthetic fixture.</strong>{' '}
              {NEXT_OVER_CONTEXT.identityWindowNote}
            </p>
            <ul>
              <li>{NEXT_OVER_CONTEXT.lockRuleNote}</li>
              <li>{NEXT_OVER_CONTEXT.immutabilityNote}</li>
              <li>{NEXT_OVER_CONTEXT.scoringRuleNote}</li>
              <li>{LEADERBOARD_POLICY_NOTE}</li>
            </ul>
          </div>
        </div>
      </details>
    </div>
  );
}
