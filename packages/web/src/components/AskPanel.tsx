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
  error: 'Demo error',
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

  return (
    <section
      className="card ai-panel ask-panel"
      aria-label="Ask the Match"
    >
      <div className="card__header ai-panel__header">
        <div className="ai-panel__title-group">
          <h2 className="card__title">Ask the Match</h2>
          <span className="ai-badge ai-badge--demo">Demo / scripted Q&amp;A</span>
        </div>
        <span className="card__meta">No live LLM calls</span>
      </div>

      {!isSignedIn ? (
        <div className="ask-guest-note" data-testid="ask-guest-note">
          <p className="ask-guest-note__text">
            Anonymous Ask remains open in this demo while decision D11 is open.
            Sign in to preview the signed-in fan flow.
          </p>
          <button
            type="button"
            className="btn btn--secondary ask-guest-note__action"
            onClick={onRequestAuth}
          >
            Sign in
          </button>
        </div>
      ) : null}

      <form className="ask-form" onSubmit={handleSubmit} noValidate>
        <label className="ask-form__label" htmlFor={inputId}>
          Question about match demo
        </label>
        <div className="ask-form__controls">
          <input
            id={inputId}
            className={
              validationError !== null
                ? 'ask-form__input ask-form__input--invalid'
                : 'ask-form__input'
            }
            type="text"
            value={question}
            placeholder="e.g., What is the current run rate and overs?"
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
            className="btn btn--primary ask-form__submit"
            disabled={isPending}
          >
            Ask
          </button>
        </div>
        {validationError !== null ? (
          <p
            id={errorId}
            className="ask-form__error"
            role="alert"
            data-testid="ask-validation-error"
          >
            {validationError}
          </p>
        ) : null}
      </form>

      <div className="ask-section">
        <p className="ask-section__label">Sample questions</p>
        <div className="ask-chips" role="group" aria-label="Sample questions">
          {ASK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn--ghost ask-chip"
              onClick={() => handlePresetClick(preset)}
            >
              {preset.question}
            </button>
          ))}
        </div>
      </div>

      <div className="ask-section">
        <p className="ask-section__label">Preview state</p>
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

      <div
        className={`ai-response ai-response--${result.status}`}
        data-testid={`ask-response-${result.status}`}
        data-status={result.status}
        role={result.status === 'error' ? 'alert' : undefined}
      >
        {result.status !== 'idle' ? (
          <div className="ai-response__header">
            <span
              className={`ai-badge ai-badge--${
                result.status === 'insufficient-data' ? 'insufficient' : result.status
              }`}
            >
              {STATUS_BADGE_LABELS[result.status]}
            </span>
          </div>
        ) : null}

        <p className="ai-response__text">{result.text}</p>

        {result.note !== undefined ? (
          <p className="ai-response__note">{result.note}</p>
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
  );
}
