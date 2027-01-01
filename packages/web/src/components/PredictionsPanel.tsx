import { useId, useState } from 'react';
import type { DemoResult } from '../demo/predictionTimeline';
import {
  NEXT_OVER_CONTEXT,
  PREDICTION_BUCKETS,
  type LeaderboardView,
  type PredictionBucket,
  type PredictionState,
} from '../fan/predictionsFixtures';
import type { M4LiveData } from '../m4/useM4Live';
import type { M4Bucket, M4PredictionRecord } from '../m4/m4-api';
import {
  ALL_OUT_WICKETS,
  getNextTargetOver,
  TOTAL_LEGAL_BALLS,
  TOTAL_OVERS,
} from '../scoreboard-metrics';
import '../styles/predictions.css';

function liveBucketLabel(value: M4Bucket | null): string {
  if (value === null) {
    return 'None selected';
  }
  const match = PREDICTION_BUCKETS.find((option) => option.value === value);
  return match ? match.label : value;
}

export interface PredictionsPanelProps {
  readonly isSignedIn: boolean;
  /** Live prediction service is not available; do not render fixture controls. */
  readonly unavailable?: boolean | undefined;
  readonly fanName?: string | undefined;
  /** Bearer token of the signed-in session; live submissions require it. */
  readonly fanToken?: string | undefined;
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
  /** 1-based local innings number (1 or 2) used for display. */
  readonly innings?: number | undefined;
  readonly matchId?: string | undefined;
  /** Live (non-demo) M4 service state; takes priority over fixture/demo flows. */
  readonly live?: M4LiveData | undefined;
  readonly demo?: {
    readonly targetOver: number | null;
    readonly matchEnded: boolean;
    readonly innings?: number | undefined;
    readonly countdown?: number | undefined;
    readonly submitting?: boolean | undefined;
    readonly submission?: {
      readonly state: 'submitting' | 'submitted' | 'locked';
      readonly bucket: PredictionBucket;
    } | undefined;
    readonly result?: DemoResult | undefined;
  } | undefined;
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
  if (props.live !== undefined) {
    return (
      <LivePredictionPanel
        live={props.live}
        isSignedIn={props.isSignedIn}
        onRequestAuth={props.onRequestAuth}
      />
    );
  }
  if (props.unavailable) {
    return (
      <div className="predict-view" data-testid="predictions-panel">
        <section className="pick" aria-label="Next-over prediction">
          <div className="pick__head">
            <h3 className="pick__title">Predictions unavailable</h3>
            <span className="prediction-status prediction-status--locked" data-testid="prediction-status-badge">Offline</span>
          </div>
          <p className="pick__context">Predictions are currently offline.</p>
        </section>
      </div>
    );
  }
  const { currentOver, legalBalls, wickets, matchId, demo } = props;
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

  const computedTargetOver = inningsComplete
    ? null
    : legalBalls !== undefined
      ? getNextTargetOver(legalBalls, wickets)
      : isInvalidWickets
        ? null
        : currentOver !== undefined
          ? deriveTargetOverFromCurrentOver(currentOver)
          : NEXT_OVER_CONTEXT.targetOver;

  const targetOver = demo === undefined ? computedTargetOver : demo.targetOver;

  return (
    <div className="predict-view" data-testid="predictions-panel">
      <div className="predict-grid predict-grid--single">
        <section className="pick" aria-label="Next-over prediction">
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
                  <li>{demo === undefined ? '10 points for the exact range.' : '10 points for an exact pick, 3 for an adjacent range.'}</li>
                </ul>
              </details>
            </>
          ) : null}
          {demo?.result && (
            <div className="prediction-result" data-testid="prediction-result" role="status" data-result={demo.result.kind}>
              <h4 className="prediction-result__label">Over {demo.result.over} result</h4>
              {demo.result.kind === 'settled' ? (
                <>
                  <strong className="prediction-result__outcome tabular-nums">
                    {demo.result.runs} {demo.result.runs === 1 ? 'run' : 'runs'}
                  </strong>
                  <p>Your pick: {getBucketLabel(demo.result.bucket)}</p>
                  <p className="prediction-result__points tabular-nums">
                    +{demo.result.points} {demo.result.points === 1 ? 'point' : 'points'}
                  </p>
                </>
              ) : (
                <>
                  <p className="prediction-result__reason">{demo.matchEnded ? 'Match ended' : 'Innings ended'}</p>
                  <strong className="prediction-result__outcome">No result</strong>
                  <p>Over did not complete</p>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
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
  onRequestAuth,
  matchId,
  legalBalls,
  demo,
  submitDemoPrediction,
  previewState,
  readOnlyPreview = false,
  previewBucket,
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
  const predictionState = previewState ?? demo?.submission?.state ?? internalPredictionState;
  const selectedBucket =
    previewBucket ?? demo?.submission?.bucket ??
    (previewState !== undefined && previewState !== 'open'
      ? (internalSelectedBucket ?? '6-10')
      : internalSelectedBucket);

  const predictionsClosed = targetOver === null;
  const isArmed = armedTargetOver !== null && armedTargetOver === targetOver;
  const noUpcomingOver =
    predictionsClosed &&
    (demo === undefined || (legalBalls ?? 0) > 0) &&
    !inningsComplete &&
    !isInvalidLegalBalls &&
    !isInvalidWickets &&
    !isInvalidCurrentOver;
  const closedTitle = demo?.matchEnded
    ? 'Match ended'
    : inningsComplete
      ? 'Innings complete'
      : noUpcomingOver
        ? 'Final over in progress'
        : 'Prediction unavailable';
  const closedMessage = demo?.matchEnded
    ? 'This demo match has ended.'
    : isAllOut && !isBallsComplete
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
    demo?.submitting === true ||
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

  // The demo owns the pending request and keeps the same button focused.
  const demoOutcomeLocked = !readOnlyPreview && demo !== undefined &&
    (demo.submission !== undefined || demo.submitting === true);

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
    if (!isArmed) {
      setArmedTargetOver(targetOver);
      return;
    }
    if (submitDemoPrediction === undefined) {
      setPredictionState('submitted');
      return;
    }

    if (demo !== undefined) {
      setArmedTargetOver(null);
      await submitDemoPrediction(targetOver, selectedBucket);
      return;
    }
    setPredictionState('submitting');
    const outcome = await submitDemoPrediction(targetOver, selectedBucket);
    setArmedTargetOver(null);
    setPredictionState(outcome === 'accepted' ? 'submitted' : 'locked');
  };

  return (
    <>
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
          Innings {demo?.innings ?? NEXT_OVER_CONTEXT.innings} · Target: Over {targetOver}
          {matchId ? ` · Match ${matchId}` : ''}
        </p>
      ) : null}

      {demo?.countdown !== undefined && demo.countdown > 0 && targetOver !== null && (
        <div className="prediction-countdown">
          <span>Countdown preview</span>
          <b
            key={demo.countdown}
            data-urgent={demo.countdown <= 5}
            aria-label={demo.countdown + ' seconds'}
          >
            {String(demo.countdown).padStart(2, '0')}
          </b>
        </div>
      )}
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
          <p className="pick-feedback" id={unavailableMessageId}>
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
                <div role="status" className="prediction-logged">
                  <strong>Prediction logged</strong>
                  <span>{getBucketLabel(selectedBucket)}</span>
                </div>
              </>
            )}
          </div>
        ) : null}

        {predictionState === 'locked' && submitDemoPrediction !== undefined && previewState === undefined ? (
          <p className="pick-feedback pick-feedback--rejected" role={demo === undefined ? 'alert' : undefined}>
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
                disabled={!canSubmit && !demoOutcomeLocked}
                aria-disabled={demoOutcomeLocked || undefined}
                aria-describedby={isMatchUnavailable ? unavailableMessageId : undefined}
              >
                {predictionState === 'submitting'
                  ? 'Submitting prediction…'
                  : predictionState === 'submitted'
                    ? demo === undefined ? 'Prediction submitted' : 'Prediction logged'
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
    </>
  );
}

/**
 * Live (non-demo) M4 panel: renders the authoritative target, the fan's own
 * pick, settlement outcomes and submission feedback from `M4LiveData`.
 * The demo/fixture flow above this function is untouched.
 */
function LivePredictionPanel({
  live,
  isSignedIn,
  onRequestAuth,
}: {
  readonly live: M4LiveData;
  readonly isSignedIn: boolean;
  readonly onRequestAuth: () => void;
}) {
  const current = live.current;
  const target = current?.eligibleTarget ?? null;
  const open = current?.submissionsOpen === true;
  const myPrediction = current?.myPrediction ?? null;
  const lockedPrediction = current?.lockedPrediction ?? null;
  const settledRows = current?.settled ?? [];

  const targetOver = target?.over ?? null;
  const targetInnings = target?.innings ?? null;
  const targetKey = target === null ? null : `${target.innings}:${target.over}`;
  // Local innings 1/2 for display (API innings is continuous, e.g. 3 = cycle 2 innings 1).
  const displayInnings = targetInnings === null ? null : ((targetInnings - 1) % 2) + 1;

  const confirmed = live.confirmedPick;
  const activeRecord = confirmed ?? myPrediction;
  const activeBucket = activeRecord?.bucket ?? null;
  const visibleRejection =
    live.rejection !== null && (targetKey === null || live.rejection.targetKey === targetKey)
      ? live.rejection
      : null;
  const isInitialLoading =
    current === null && (live.predictionsStatus === 'idle' || live.predictionsStatus === 'loading');
  const isMissingDataFailure =
    current === null && (live.predictionsStatus === 'unavailable' || live.predictionsStatus === 'error');
  const heading = targetOver !== null
    ? `Runs in Over ${targetOver}`
    : isInitialLoading
      ? 'Next-over prediction'
      : isMissingDataFailure
        ? 'Predictions unavailable'
        : 'No upcoming over';

  return (
    <div className="predict-view" data-testid="predictions-panel">
      <div className="predict-grid predict-grid--single">
        <section
          className="pick"
          aria-label="Next-over prediction"
          aria-busy={live.predictionsStatus === 'loading' || undefined}
        >
          <div className="pick__head">
            <h3 className="pick__title">{heading}</h3>
            {targetOver !== null && live.predictionsStatus !== 'error' && live.predictionsStatus !== 'unavailable' ? (
              <span
                className={`prediction-status ${
                  live.predictionsStatus === 'loading'
                    ? 'prediction-status--submitting'
                    : open
                      ? 'prediction-status--open'
                      : 'prediction-status--locked'
                }`}
                data-testid="prediction-status-badge"
              >
                <span>{live.predictionsStatus === 'loading' ? 'Updating' : open ? 'Open' : 'Locked'}</span>
              </span>
            ) : null}
          </div>
          {targetOver !== null ? (
            <p className="pick__context tabular-nums">
              Innings {displayInnings} · Target: Over {targetOver}
            </p>
          ) : null}

          {isInitialLoading ? (
            <p className="pick-feedback" data-testid="prediction-loading">
              Loading predictions…
            </p>
          ) : null}

          {live.predictionsStatus === 'unavailable' ? (
            <p className="pick-feedback" data-testid="prediction-unavailable">
              {live.predictionsMessage ?? 'Predictions are offline.'}
            </p>
          ) : null}

          {live.predictionsStatus === 'error' ? (
            <>
              <p className="pick-feedback pick-feedback--rejected" role="alert">
                {live.predictionsMessage ?? 'Predictions are temporarily unavailable.'}
              </p>
              <div className="pick-actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={live.refresh}
                >
                  Retry predictions
                </button>
              </div>
            </>
          ) : null}

          {lockedPrediction !== null ? (
            <p className="pick-feedback pick-feedback--locked" data-testid="prediction-locked">
              Innings {((lockedPrediction.innings - 1) % 2) + 1} · Over {lockedPrediction.over} · Your pick:{' '}
              <strong>{liveBucketLabel(lockedPrediction.bucket)}</strong>. Locked.
            </p>
          ) : null}

          {activeRecord !== null && targetOver !== null ? (
            <p
              className="pick-feedback pick-feedback--submitted"
              data-testid="prediction-submitted"
            >
              Your pick: <strong>{liveBucketLabel(activeBucket)}</strong>.
              {activeRecord.status === 'locked'
                ? ' It is locked and final.'
                : activeRecord.status === 'accepted'
                  ? ' It is final for this over.'
                  : null}
            </p>
          ) : null}

          {visibleRejection !== null ? (
            <p
              className="pick-feedback pick-feedback--rejected"
              role="alert"
              data-testid="prediction-rejected"
            >
              {visibleRejection.message}
            </p>
          ) : null}

          {live.submitting ? (
            <p
              className="pick-feedback pick-feedback--submitting"
              data-testid="prediction-submitting"
            >
              Submitting prediction…
            </p>
          ) : null}

          {settledRows.length > 0 ? (
            <div className="prediction-result" data-testid="prediction-result">
              <h4 className="prediction-result__label">Settled picks</h4>
              {settledRows.map((record) => (
                <SettledPickRow key={`${record.innings}:${record.over}`} record={record} />
              ))}
            </div>
          ) : null}

          {!isInitialLoading && !isMissingDataFailure ? (
            <div className="pick-actions">
              {target === null || !open ? (
                <span className="pick-actions__guest" data-testid="live-prediction-closed">
                  {target === null
                    ? 'No more overs to predict.'
                    : open === false
                      ? 'Picks are closed for this over.'
                      : null}
                </span>
              ) : !isSignedIn ? (
                <button
                  type="button"
                  className="btn btn--action"
                  onClick={onRequestAuth}
                  data-testid="guest-prompt"
                >
                  Sign in to submit prediction
                </button>
              ) : activeRecord === null ? (
                <fieldset
                  className="pred-buckets"
                  data-testid="live-bucket-picker"
                  disabled={live.submitting || live.predictionsStatus !== 'ready'}
                >
                  <legend className="sr-only">Predict runs in Over {targetOver}</legend>
                  <div className="bucket-grid">
                    {PREDICTION_BUCKETS.map((bucket) => (
                      <button
                        key={bucket.value}
                        type="button"
                        className="bucket bucket--button"
                        onClick={() => {
                          void live.submit(
                            { innings: target.innings, over: target.over },
                            bucket.value,
                          );
                        }}
                        data-testid={`live-bucket-${bucket.value}`}
                      >
                        <span className="bucket__text tabular-nums">
                          <b>{bucket.shortLabel}</b> <small>runs</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function SettledPickRow({ record }: { readonly record: M4PredictionRecord }) {
  const points = record.pointsAwarded;
  const runs = record.actualRuns;
  return (
    <p className="prediction-result__row" data-testid="prediction-settled-row">
      Over {record.over} · {record.bucket} · {record.status === 'voided'
        ? 'voided, no points'
        : `${points ?? 0} points${runs !== null ? ` (actual ${runs} runs)` : ''}`}
    </p>
  );
}
