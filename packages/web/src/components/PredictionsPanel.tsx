import { useId, useState } from 'react';
import {
  LEADERBOARD_FIXTURE_EMPTY,
  LEADERBOARD_FIXTURE_POPULATED,
  NEXT_OVER_CONTEXT,
  PREDICTION_BUCKETS,
  type LeaderboardView,
  type PredictionBucket,
  type PredictionState,
} from '../fan/predictionsFixtures';
import {
  ALL_OUT_WICKETS,
  getNextTargetOver,
  TOTAL_LEGAL_BALLS,
  TOTAL_OVERS,
} from '../scoreboard-metrics';
import '../styles/predictions.css';

export interface PredictionsPanelProps {
  readonly isSignedIn: boolean;
  readonly fanName?: string | undefined;
  readonly onRequestAuth: () => void;
  /**
   * 1-based over currently in progress (e.g. 2 during 1.2 overs -> targets Over 3).
   * Ignored when `legalBalls` is supplied.
   */
  readonly currentOver?: number | undefined;
  /** Raw legal-balls count; when supplied, upcoming target over is derived from this (preferred). */
  readonly legalBalls?: number | undefined;
  /** Current wickets fallen; when 10 or more, the innings is complete (all out). */
  readonly wickets?: number | undefined;
  readonly matchId?: string | undefined;
  readonly submitDemoPrediction?: (
    targetOver: number,
    bucket: PredictionBucket,
  ) => Promise<'accepted' | 'over-started'>;
  /** Test seam for locked/rejected/submitting UI that is otherwise unreachable. */
  readonly previewState?: PredictionState | undefined;
  readonly readOnlyPreview?: boolean | undefined;
  readonly previewBucket?: PredictionBucket | undefined;
  readonly previewLeaderboardView?: LeaderboardView | undefined;
}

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

/**
 * Derive the next upcoming target over from a 1-based in-progress over number.
 * Returns null for invalid values or once the final over is underway (no Over 6 in a 5-over innings).
 */
function deriveTargetOverFromCurrentOver(currentOver: number): number | null {
  if (!Number.isFinite(currentOver) || currentOver < 1) {
    return null;
  }
  const nextOver = Math.floor(currentOver) + 1;
  return nextOver > TOTAL_OVERS ? null : nextOver;
}

export function PredictionsPanel(props: PredictionsPanelProps) {
  const { currentOver, legalBalls, wickets, matchId } = props;
  const isAllOut =
    wickets !== undefined &&
    Number.isFinite(wickets) &&
    Math.floor(wickets) >= ALL_OUT_WICKETS;
  const isBallsComplete =
    legalBalls !== undefined &&
    Number.isFinite(legalBalls) &&
    Math.floor(legalBalls) >= TOTAL_LEGAL_BALLS;
  const isInvalidLegalBalls =
    legalBalls !== undefined && (!Number.isFinite(legalBalls) || legalBalls < 0);
  const isInvalidWickets =
    wickets !== undefined && (!Number.isFinite(wickets) || wickets < 0);
  const isInvalidCurrentOver =
    legalBalls === undefined &&
    currentOver !== undefined &&
    (!Number.isFinite(currentOver) || currentOver < 1);
  const inningsComplete = isAllOut || isBallsComplete;

  const targetOver = inningsComplete
    ? null
    : legalBalls !== undefined
      ? getNextTargetOver(legalBalls, wickets)
      : isInvalidWickets
        ? null
        : currentOver !== undefined
          ? deriveTargetOverFromCurrentOver(currentOver)
          : NEXT_OVER_CONTEXT.targetOver;

  return (
    <PredictionTarget
      key={JSON.stringify([matchId, targetOver])}
      {...props}
      targetOver={targetOver}
      isAllOut={isAllOut}
      isBallsComplete={isBallsComplete}
      isInvalidLegalBalls={isInvalidLegalBalls}
      isInvalidWickets={isInvalidWickets}
      isInvalidCurrentOver={isInvalidCurrentOver}
      inningsComplete={inningsComplete}
    />
  );
}

interface PredictionTargetProps extends PredictionsPanelProps {
  readonly targetOver: number | null;
  readonly isAllOut: boolean;
  readonly isBallsComplete: boolean;
  readonly isInvalidLegalBalls: boolean;
  readonly isInvalidWickets: boolean;
  readonly isInvalidCurrentOver: boolean;
  readonly inningsComplete: boolean;
}

function PredictionTarget({
  isSignedIn,
  fanName,
  onRequestAuth,
  matchId,
  submitDemoPrediction,
  previewState,
  readOnlyPreview = false,
  previewBucket,
  previewLeaderboardView,
  targetOver,
  isAllOut,
  isBallsComplete,
  isInvalidLegalBalls,
  isInvalidWickets,
  isInvalidCurrentOver,
  inningsComplete,
}: PredictionTargetProps) {
  const unavailableMessageId = useId();
  const [internalPredictionState, setPredictionState] = useState<PredictionState>('open');
  const [internalSelectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [armedTargetOver, setArmedTargetOver] = useState<number | null>(null);
  const predictionState = previewState ?? internalPredictionState;
  const selectedBucket =
    previewBucket ??
    (previewState !== undefined && previewState !== 'open'
      ? (internalSelectedBucket ?? '6-10')
      : internalSelectedBucket);
  const leaderboardView = previewLeaderboardView ?? 'populated';

  const predictionsClosed = targetOver === null;
  const isArmed = armedTargetOver !== null && armedTargetOver === targetOver;
  const noUpcomingOver =
    predictionsClosed &&
    !inningsComplete &&
    !isInvalidLegalBalls &&
    !isInvalidWickets &&
    !isInvalidCurrentOver;
  const closedTitle = inningsComplete
    ? 'Innings complete'
    : noUpcomingOver
      ? 'Final over in progress'
      : 'Prediction unavailable';
  const closedMessage = isAllOut && !isBallsComplete
    ? 'All out. No more predictions this innings.'
    : isBallsComplete
      ? 'All overs are complete. No more predictions this innings.'
      : noUpcomingOver
        ? 'No more upcoming overs to predict this innings.'
        : 'Target over is unavailable.';
  const statusMeta = getStatusMeta(predictionState);
  const inputsDisabled =
    predictionsClosed ||
    readOnlyPreview ||
    predictionState === 'submitting' ||
    predictionState === 'submitted' ||
    predictionState === 'locked';

  const isMatchUnavailable = submitDemoPrediction !== undefined && matchId === undefined;
  const canSubmit =
    !inputsDisabled &&
    isSignedIn &&
    !isMatchUnavailable &&
    predictionState === 'selected' &&
    selectedBucket !== null;

  const leaderboardRows =
    leaderboardView === 'populated'
      ? LEADERBOARD_FIXTURE_POPULATED
      : LEADERBOARD_FIXTURE_EMPTY;

  const handleBucketChange = (bucket: PredictionBucket) => {
    if (inputsDisabled) {
      return;
    }
    setSelectedBucket(bucket);
    setArmedTargetOver(null);
    setPredictionState('selected');
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || targetOver === null || selectedBucket === null) {
      return;
    }
    if (submitDemoPrediction === undefined) {
      setPredictionState('submitted');
      return;
    }
    if (!isArmed) {
      setArmedTargetOver(targetOver);
      return;
    }

    setPredictionState('submitting');
    const outcome = await submitDemoPrediction(targetOver, selectedBucket);
    setArmedTargetOver(null);
    setPredictionState(outcome === 'accepted' ? 'submitted' : 'locked');
  };

  return (
    <div className="predict-view" data-testid="predictions-panel">
      <div className="predict-grid">
        <section className="pick" aria-label="Next-over prediction">
          <div className="pick__head">
            <h3 className="pick__title">
              {targetOver === null ? closedTitle : `Runs in Over ${targetOver}`}
            </h3>
            {targetOver !== null ? (
              <span
                className={`prediction-status ${statusMeta.modifier}`}
                data-testid="prediction-status-badge"
              >
                <span>{statusMeta.label}</span>
              </span>
            ) : null}
          </div>
          {targetOver !== null ? (
            <p className="pick__context tabular-nums">
              Innings {NEXT_OVER_CONTEXT.innings} · Target: Over {targetOver}
              {matchId ? ` · Match ${matchId}` : ''}
            </p>
          ) : null}

          <form className="pick__form" onSubmit={handleSubmit} noValidate>
            {targetOver === null ? (
              <p className="pick-feedback">{closedMessage}</p>
            ) : (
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
            )}

            {targetOver !== null && isMatchUnavailable ? (
              <p className="pick-feedback" role="status" id={unavailableMessageId}>
                Predictions are unavailable until match data is loaded.
              </p>
            ) : null}

            {targetOver !== null && !isMatchUnavailable && predictionState === 'open' ? (
              <p className="pick-feedback">
                {isSignedIn
                  ? 'Choose a range to prepare your prediction.'
                  : 'Choose a range. Sign in to submit your pick.'}
              </p>
            ) : null}

            {targetOver !== null && !isMatchUnavailable && predictionState === 'selected' ? (
              <p className="pick-feedback pick-feedback--selected">
                Selected: <strong>{getBucketLabel(selectedBucket)}</strong>.{' '}
                {isSignedIn
                  ? isArmed
                    ? 'Confirm to submit your pick.'
                    : submitDemoPrediction === undefined
                      ? 'Submit to lock in your pick.'
                      : 'Review your pick before confirming.'
                  : 'Sign in to submit your pick.'}
              </p>
            ) : null}

            {predictionState === 'submitting' ? (
              <p
                className="pick-feedback pick-feedback--submitting"
                data-testid="prediction-submitting"
              >
                Submitting prediction…
              </p>
            ) : null}

            {predictionState === 'submitted' ? (
              <div
                className="pick-feedback pick-feedback--submitted"
                data-testid="prediction-submitted"
              >
                {submitDemoPrediction === undefined ? (
                  <>
                    Accepted pick: <strong>{getBucketLabel(selectedBucket)}</strong>.{' '}
                    {targetOver !== null
                      ? `Your pick for Over ${targetOver} is final.`
                      : 'Your pick is final.'}
                  </>
                ) : (
                  <>
                    <strong>Prediction logged</strong>
                    <br />
                    {getBucketLabel(selectedBucket)}
                  </>
                )}
              </div>
            ) : null}

            {predictionState === 'locked' && submitDemoPrediction !== undefined && previewState === undefined ? (
              <p className="pick-feedback pick-feedback--rejected" role="alert">
                Over already started.
              </p>
            ) : predictionState === 'locked' ? (
              <div
                className="pick-feedback pick-feedback--locked"
                data-testid="prediction-locked"
              >
                {targetOver !== null
                  ? `Over ${targetOver} has started. Picks lock on the first delivery, including a wide or no-ball.`
                  : 'Picks are closed for this innings.'}
              </div>
            ) : null}

            {predictionState === 'rejected' ? (
              <div
                className="pick-feedback pick-feedback--rejected"
                role="alert"
                data-testid="prediction-rejected"
              >
                Prediction rejected: conflict or duplicate pick already recorded. No
                pick was changed.
              </div>
            ) : null}

            {targetOver !== null ? (
              <div className="pick-actions">
                {!isSignedIn ? (
                  <span className="pick-actions__guest" data-testid="guest-prompt">
                    <button
                      type="button"
                      className="btn btn--action"
                      onClick={onRequestAuth}
                    >
                      Sign in to submit prediction
                    </button>
                  </span>
                ) : (
                  <button
                    type="submit"
                    className="btn btn--action"
                    disabled={!canSubmit}
                    aria-describedby={isMatchUnavailable ? unavailableMessageId : undefined}
                  >
                    {predictionState === 'submitting'
                      ? 'Submitting prediction…'
                      : predictionState === 'submitted'
                        ? 'Prediction submitted'
                        : predictionState === 'locked'
                          ? 'Prediction closed'
                          : isArmed
                            ? 'Confirm prediction'
                            : 'Submit prediction'}
                  </button>
                )}
              </div>
            ) : null}
          </form>

          {targetOver !== null ? (
            <>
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
                  <li>10 points for the exact range.</li>
                </ul>
              </details>
              <p className="lock-rule">
                Locks on the first delivery, including a wide or no-ball. Accepted picks
                are final.
              </p>
            </>
          ) : null}
        </section>

        <section className="leaderboard" aria-label="Leaderboard">
          <div className="leaderboard__head">
            <h3 className="leaderboard__title">Leaderboard</h3>
            <p className="leaderboard__sub">Match standings</p>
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
                <caption className="sr-only">Match leaderboard</caption>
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
    </div>
  );
}
