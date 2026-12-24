import { useId, useState, type FormEvent } from 'react';
import {
  ASK_PRESETS,
  matchAskFixture,
  type AskFixtureResult,
  type AskPreset,
  type AskStatus,
} from '../fan/aiFixtures';
import '../styles/ai.css';

export interface AskPanelProps {
  readonly isSignedIn: boolean;
  readonly onRequestAuth: () => void;
}

const PREVIEW_STATES: readonly {
  readonly value: AskStatus;
  readonly label: string;
}[] = [
  { value: 'idle', label: 'Idle' },
  { value: 'pending', label: 'Pending' },
  { value: 'answered', label: 'Answered' },
  { value: 'insufficient-data', label: 'Insufficient data' },
  { value: 'error', label: 'Error' },
];

const STATUS_BADGE_LABELS: Readonly<
  Record<Exclude<AskStatus, 'idle'>, string>
> = {
  pending: 'Checking',
  answered: 'Demo fixture',
  'insufficient-data': 'Insufficient data',
  error: 'Demo service unavailable',
};

export function AskPanel({ isSignedIn, onRequestAuth }: AskPanelProps) {
  const inputId = useId();
  const errorId = useId();

  const [question, setQuestion] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<AskStatus>('idle');
  const [result, setResult] = useState<AskFixtureResult>(() =>
    matchAskFixture('', 'idle'),
  );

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
    const nextResult = matchAskFixture(trimmed);
    setPreviewState(nextResult.status);
    setResult(nextResult);
  }

  function handlePresetClick(preset: AskPreset): void {
    setQuestion(preset.question);
    setValidationError(null);
    setPreviewState(preset.outcome);
    setResult(matchAskFixture(preset.question, preset.outcome));
  }

  function handlePreviewClick(status: AskStatus): void {
    setValidationError(null);
    applyState(status, question);
  }

  function handleTryAgain(): void {
    setValidationError(null);
    applyState('idle', question);
  }

  const isPending = previewState === 'pending';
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
              <span className="ai-badge ai-badge--demo">Demo / scripted Q&amp;A</span>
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
          data-state={result.status}
          data-testid={`ask-response-${result.status}`}
          data-status={result.status}
          role={result.status === 'error' ? 'alert' : result.status !== 'idle' ? 'status' : undefined}
          aria-live={result.status !== 'error' && result.status !== 'idle' ? 'polite' : undefined}
        >
          <div className="ledger__head">
            <h3 className="ledger__title">Answer</h3>
            {result.status !== 'idle' ? (
              <span
                className={`state-tag${
                  result.status === 'answered'
                    ? ' state-tag--green'
                    : result.status === 'error'
                      ? ' state-tag--rose'
                      : ' state-tag--amber'
                }`}
              >
                {STATUS_BADGE_LABELS[result.status]}
              </span>
            ) : (
              <span className="state-tag">Demo fixture</span>
            )}
          </div>

          <div className={`answer-body ai-response--${result.status}`}>
            <p className="answer-body__text">{result.text}</p>

            {result.note !== undefined ? (
              <p className="answer-source">{result.note}</p>
            ) : null}

            {result.status === 'error' ? (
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
                Guests can ask questions in this demo (D11 open).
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

      <div className="ask-preview-strip">
        <span className="ask-section__label">Preview state</span>
        <div className="ask-state-switcher" role="group" aria-label="Preview state">
          {PREVIEW_STATES.map((stateOption) => {
            const isSelected = previewState === stateOption.value;
            return (
              <button
                key={stateOption.value}
                type="button"
                className={
                  isSelected
                    ? 'btn btn--secondary ask-state-btn ask-state-btn--active'
                    : 'btn btn--ghost ask-state-btn'
                }
                aria-pressed={isSelected}
                onClick={() => handlePreviewClick(stateOption.value)}
              >
                {stateOption.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
