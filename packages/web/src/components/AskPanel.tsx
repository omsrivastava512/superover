import { useId, useState, type FormEvent } from 'react';
import {
  ASK_PRESETS,
  matchAskFixture,
  type AskFixtureResult,
  type AskPreset,
  type AskStatus,
} from '../fan/askFixtures';
import '../styles/ai.css';

export interface AskPanelProps {
  readonly isSignedIn: boolean;
  readonly onRequestAuth: () => void;
  /** Test seam for pending/error preview states. */
  readonly previewStatus?: AskStatus | undefined;
  readonly onClearPreview?: (() => void) | undefined;
}

const STATUS_BADGE_LABELS: Readonly<
  Record<Exclude<AskStatus, 'idle'>, string>
> = {
  pending: 'Checking',
  answered: 'Answered',
  'insufficient-data': 'Insufficient data',
  error: 'Unavailable',
};

export function AskPanel({
  isSignedIn,
  onRequestAuth,
  previewStatus,
  onClearPreview,
}: AskPanelProps) {
  const inputId = useId();
  const errorId = useId();

  const [question, setQuestion] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<AskStatus>('idle');
  const [result, setResult] = useState<AskFixtureResult>(() =>
    matchAskFixture('', 'idle'),
  );
  const activeStatus = previewStatus ?? previewState;
  const activeResult =
    previewStatus !== undefined
      ? matchAskFixture(question, previewStatus)
      : result;

  function applyState(nextStatus: AskStatus, nextQuestion: string): void {
    setPreviewState(nextStatus);
    setResult(matchAskFixture(nextQuestion, nextStatus));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length === 0) {
      setValidationError('Please enter a question or pick a sample below.');
      return;
    }

    setValidationError(null);
    onClearPreview?.();
    const nextResult = matchAskFixture(trimmed);
    setPreviewState(nextResult.status);
    setResult(nextResult);
  }

  function handlePresetClick(preset: AskPreset): void {
    onClearPreview?.();
    setQuestion(preset.question);
    setValidationError(null);
    setPreviewState(preset.outcome);
    setResult(matchAskFixture(preset.question, preset.outcome));
  }

  function handleTryAgain(): void {
    onClearPreview?.();
    setValidationError(null);
    applyState('idle', question);
  }

  const isPending = activeStatus === 'pending';
  const activePresetQuestion = question.trim().toLowerCase();

  return (
    <section
      className="ask-view"
      aria-label="Ask the Match"
    >
      <div className="ask-grid">
        <section className="ask-form-panel" aria-label="Ask form">
          <form className="ask-form" onSubmit={handleSubmit} noValidate>
            <div className="ask-form__head">
              <label className="ask-form__label" htmlFor={inputId}>
                Your question
              </label>
            </div>
            <div className="input-row">
              <input
                id={inputId}
                className={
                  validationError !== null
                    ? 'ask-form__input ask-form__input--invalid'
                    : 'ask-form__input'
                }
                type="text"
                value={question}
                placeholder="Ask about the score, overs or a delivery"
                autoComplete="off"
                aria-invalid={validationError !== null}
                aria-describedby={validationError !== null ? errorId : undefined}
                onChange={(event) => {
                  setQuestion(event.target.value);
                  if (validationError !== null) {
                    setValidationError(null);
                  }
                }}
              />
              <button
                type="submit"
                className="btn btn--action ask-form__submit"
                disabled={isPending}
              >
                Ask
              </button>
            </div>
            {validationError !== null ? (
              <p
                id={errorId}
                className="input-error"
                role="alert"
                data-testid="ask-validation-error"
              >
                {validationError}
              </p>
            ) : null}
          </form>
        </section>

        <section
          className="ledger answer"
          aria-label="Match answer"
          data-state={activeResult.status}
          data-testid={`ask-response-${activeResult.status}`}
          data-status={activeResult.status}
          role={activeResult.status === 'error' ? 'alert' : activeResult.status !== 'idle' ? 'status' : undefined}
          aria-live={activeResult.status !== 'error' && activeResult.status !== 'idle' ? 'polite' : undefined}
        >
          <div className="ledger__head">
            <h3 className="ledger__title">Answer</h3>
            {activeResult.status !== 'idle' ? (
              <span
                className={`state-tag${
                  activeResult.status === 'answered'
                    ? ' state-tag--green'
                    : activeResult.status === 'error'
                      ? ' state-tag--rose'
                      : ' state-tag--amber'
                }`}
              >
                {STATUS_BADGE_LABELS[activeResult.status]}
              </span>
            ) : null}
          </div>

          <div className={`answer-body ai-response--${activeResult.status}`}>
            <p className="answer-body__text">{activeResult.text}</p>

            {activeResult.note !== undefined ? (
              <p className="answer-source">{activeResult.note}</p>
            ) : null}

            {activeResult.status === 'error' ? (
              <button
                type="button"
                className="btn btn--secondary ai-response__retry"
                onClick={handleTryAgain}
              >
                Try again
              </button>
            ) : null}
          </div>
        </section>

        <section className="ledger ask-examples" aria-label="Sample questions">
          <div className="ledger__head">
            <h3 className="ledger__title">Sample questions</h3>
          </div>
          <div className="ask-samples" role="group" aria-label="Sample questions">
            {ASK_PRESETS.map((preset) => {
              const isActive =
                activePresetQuestion.length > 0 &&
                activePresetQuestion === preset.question.trim().toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`sample-button${isActive ? ' active' : ''}`}
                  onClick={() => handlePresetClick(preset)}
                >
                  <span>{preset.question}</span>
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
              );
            })}
          </div>
          {!isSignedIn ? (
            <div className="ask-guest" data-testid="ask-guest-note">
              <p>
                Guests can ask questions. Sign in to keep your session.
              </p>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={onRequestAuth}
              >
                Sign in
              </button>
            </div>
          ) : null}
        </section>
      </div>
    </section>
  );
}
