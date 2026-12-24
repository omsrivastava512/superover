import { type FormEvent, type KeyboardEvent, useId, useState } from 'react';
import {
  authenticateFixture,
  DEMO_MIN_PASSWORD_LENGTH,
  type AuthFieldErrors,
  type AuthMode,
  type AuthOutcome,
  type FanSession,
  GUEST_SESSION,
  SYNTHETIC_ACCOUNTS,
} from '../fan/authFixtures';
import '../styles/auth.css';

export interface AuthViewProps {
  readonly session: FanSession;
  readonly onSessionChange: (session: FanSession) => void;
  readonly onContinueAsGuest: () => void;
  readonly onClose?: (() => void) | undefined;
  readonly initialMode?: AuthMode | undefined;
}

const AUTH_MODES: readonly AuthMode[] = ['signin', 'signup'];

const OUTCOME_LABELS: Readonly<Record<AuthOutcome, string>> = {
  success: 'Success',
  submitting: 'Submitting',
  error: 'Fixture error',
};

export function AuthView({
  session,
  onSessionChange,
  onContinueAsGuest,
  onClose,
  initialMode = 'signin',
}: AuthViewProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const signinTabId = `${baseId}-tab-signin`;
  const signupTabId = `${baseId}-tab-signup`;
  const panelId = `${baseId}-panel`;
  const nameInputId = `${baseId}-name`;
  const nameErrorId = `${baseId}-name-error`;
  const emailInputId = `${baseId}-email`;
  const emailErrorId = `${baseId}-email-error`;
  const passwordInputId = `${baseId}-password`;
  const passwordHintId = `${baseId}-password-hint`;
  const passwordErrorId = `${baseId}-password-error`;
  const outcomeSelectId = `${baseId}-outcome`;

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [scriptedOutcome, setScriptedOutcome] = useState<AuthOutcome>('success');
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetFeedback = () => {
    setFieldErrors({});
    setIsSubmitting(false);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleModeChange = (nextMode: AuthMode) => {
    if (nextMode === mode) {
      return;
    }
    setMode(nextMode);
    resetFeedback();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = AUTH_MODES.indexOf(mode);
    let targetMode: AuthMode | undefined;

    if (event.key === 'ArrowRight') {
      targetMode = AUTH_MODES[(currentIndex + 1) % AUTH_MODES.length];
    } else if (event.key === 'ArrowLeft') {
      targetMode =
        AUTH_MODES[(currentIndex - 1 + AUTH_MODES.length) % AUTH_MODES.length];
    } else if (event.key === 'Home') {
      targetMode = AUTH_MODES[0];
    } else if (event.key === 'End') {
      targetMode = AUTH_MODES[AUTH_MODES.length - 1];
    }

    if (targetMode === undefined) {
      return;
    }

    event.preventDefault();
    handleModeChange(targetMode);
    const nextTabId = targetMode === 'signin' ? signinTabId : signupTabId;
    document.getElementById(nextTabId)?.focus();
  };

  const handleOutcomeChange = (nextOutcome: AuthOutcome) => {
    setScriptedOutcome(nextOutcome);
    setIsSubmitting(false);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleFillSyntheticAccount = (accountIndex: number) => {
    const account = SYNTHETIC_ACCOUNTS[accountIndex];
    if (account === undefined) {
      return;
    }
    setMode('signin');
    setName(account.user.name);
    setEmail(account.user.email);
    setPassword(account.demoPassphraseHint);
    resetFeedback();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const result = authenticateFixture(
      mode,
      { name, email, password },
      scriptedOutcome,
    );

    if (result.status === 'validation-error') {
      setFieldErrors(result.fieldErrors);
      setIsSubmitting(false);
      setStatusMessage(null);
      setErrorMessage(result.message);
      return;
    }

    setFieldErrors({});

    if (result.status === 'submitting') {
      setIsSubmitting(true);
      setErrorMessage(null);
      setStatusMessage(result.message);
      return;
    }

    if (result.status === 'error') {
      setIsSubmitting(false);
      setStatusMessage(null);
      setErrorMessage(result.message);
      return;
    }

    setIsSubmitting(false);
    setErrorMessage(null);
    setStatusMessage(`Signed in as ${result.session.user.name} (demo session).`);
    onSessionChange(result.session);
  };

  const handleSignOut = () => {
    resetFeedback();
    setPassword('');
    onSessionChange(GUEST_SESSION);
  };

  const passwordDescribedBy =
    fieldErrors.password !== undefined
      ? `${passwordHintId} ${passwordErrorId}`
      : passwordHintId;

  if (session.status === 'signed-in') {
    return (
      <section className="card auth-card" aria-labelledby={headingId}>
        <div className="card__header auth-card__header">
          <div className="auth-card__heading-group">
            <h2 id={headingId} className="card__title">
              Demo Fan Session
            </h2>
            <p className="card__meta">
              Synthetic in-memory session only — no tokens or storage used.
            </p>
          </div>
          <span className="auth-badge" data-testid="auth-demo-badge">
            Demo-only
          </span>
        </div>

        <div className="auth-profile" data-testid="auth-signed-in">
          <div className="auth-profile__identity">
            <p className="auth-profile__name">{session.user.name}</p>
            <p className="auth-profile__email">{session.user.email}</p>
          </div>
          <span className="auth-role-badge" data-testid="auth-role-badge">
            Role: {session.user.role}
          </span>
        </div>

        {statusMessage !== null ? (
          <p className="auth-feedback auth-feedback--info" aria-live="polite">
            {statusMessage}
          </p>
        ) : null}

        <div className="auth-actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={onClose ?? onContinueAsGuest}
          >
            Return to match centre
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleSignOut}
          >
            Sign out
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card auth-card" aria-labelledby={headingId}>
      <div className="card__header auth-card__header">
        <div className="auth-card__heading-group">
          <h2 id={headingId} className="card__title">
            Fan Account (Demo)
          </h2>
          <p className="card__meta">
            Synthetic in-memory session only — no real passwords, tokens,
            localStorage, or network calls.
          </p>
        </div>
        <span className="auth-badge" data-testid="auth-demo-badge">
          Demo-only
        </span>
      </div>

      <p className="auth-disclosure">
        Account rules (I03), identity owner (I04), session lifecycle (I05), and
        view placement (B02) remain open in the decision registry.
      </p>

      <div
        className="auth-tabs"
        role="tablist"
        aria-label="Authentication mode"
      >
        <button
          id={signinTabId}
          type="button"
          role="tab"
          aria-selected={mode === 'signin'}
          aria-controls={panelId}
          tabIndex={mode === 'signin' ? 0 : -1}
          className={`auth-tab ${mode === 'signin' ? 'auth-tab--active' : ''}`}
          onClick={() => handleModeChange('signin')}
          onKeyDown={handleTabKeyDown}
        >
          Sign in
        </button>
        <button
          id={signupTabId}
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          aria-controls={panelId}
          tabIndex={mode === 'signup' ? 0 : -1}
          className={`auth-tab ${mode === 'signup' ? 'auth-tab--active' : ''}`}
          onClick={() => handleModeChange('signup')}
          onKeyDown={handleTabKeyDown}
        >
          Sign up
        </button>
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={mode === 'signin' ? signinTabId : signupTabId}
        className="auth-panel"
      >
        <form
          className="auth-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          {mode === 'signup' ? (
            <div className="auth-field">
              <label className="auth-label" htmlFor={nameInputId}>
                Display name
              </label>
              <input
                id={nameInputId}
                className="auth-input"
                type="text"
                name="name"
                autoComplete="off"
                value={name}
                aria-invalid={fieldErrors.name !== undefined}
                aria-describedby={
                  fieldErrors.name !== undefined ? nameErrorId : undefined
                }
                onChange={(event) => {
                  setName(event.target.value);
                  if (fieldErrors.name !== undefined) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      name: undefined,
                    }));
                  }
                }}
              />
              {fieldErrors.name !== undefined ? (
                <p
                  id={nameErrorId}
                  className="auth-field-error"
                  data-testid="auth-name-error"
                >
                  <span className="auth-error-glyph" aria-hidden="true">
                    !
                  </span>{' '}
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="auth-field">
            <label className="auth-label" htmlFor={emailInputId}>
              Email
            </label>
            <input
              id={emailInputId}
              className="auth-input"
              type="email"
              name="email"
              autoComplete="off"
              inputMode="email"
              placeholder="ananya@demo.krikbuzz.local"
              value={email}
              aria-invalid={fieldErrors.email !== undefined}
              aria-describedby={
                fieldErrors.email !== undefined ? emailErrorId : undefined
              }
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email !== undefined) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    email: undefined,
                  }));
                }
              }}
            />
            {fieldErrors.email !== undefined ? (
              <p
                id={emailErrorId}
                className="auth-field-error"
                data-testid="auth-email-error"
              >
                <span className="auth-error-glyph" aria-hidden="true">
                  !
                </span>{' '}
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor={passwordInputId}>
              Passphrase (demo only)
            </label>
            <input
              id={passwordInputId}
              className="auth-input"
              type="password"
              name="password"
              autoComplete="off"
              value={password}
              aria-invalid={fieldErrors.password !== undefined}
              aria-describedby={passwordDescribedBy}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password !== undefined) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    password: undefined,
                  }));
                }
              }}
            />
            <p id={passwordHintId} className="auth-field-hint">
              Minimum {DEMO_MIN_PASSWORD_LENGTH} characters (demo-only
              placeholder; I03 is open).
            </p>
            {fieldErrors.password !== undefined ? (
              <p
                id={passwordErrorId}
                className="auth-field-error"
                data-testid="auth-password-error"
              >
                <span className="auth-error-glyph" aria-hidden="true">
                  !
                </span>{' '}
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <div className="auth-field auth-field--outcome">
            <label className="auth-label" htmlFor={outcomeSelectId}>
              Demo outcome
            </label>
            <select
              id={outcomeSelectId}
              className="auth-select"
              value={scriptedOutcome}
              onChange={(event) =>
                handleOutcomeChange(event.target.value as AuthOutcome)
              }
            >
              {(Object.keys(OUTCOME_LABELS) as AuthOutcome[]).map((outcome) => (
                <option key={outcome} value={outcome}>
                  {OUTCOME_LABELS[outcome]}
                </option>
              ))}
            </select>
          </div>

          {errorMessage !== null ? (
            <div
              className="auth-feedback auth-feedback--error"
              role="alert"
              data-testid="auth-error-alert"
            >
              <span className="auth-error-glyph" aria-hidden="true">
                !
              </span>
              <span className="auth-feedback__text">
                <strong>Error:</strong> {errorMessage}
              </span>
            </div>
          ) : null}

          {statusMessage !== null ? (
            <div
              className="auth-feedback auth-feedback--info"
              role="status"
              aria-live="polite"
              data-testid="auth-status-message"
            >
              <span className="auth-feedback__text">{statusMessage}</span>
            </div>
          ) : null}

          <div className="auth-actions">
            <button
              type="submit"
              className="btn btn--primary"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Submitting…'
                : mode === 'signin'
                  ? 'Sign in'
                  : 'Create demo account'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onContinueAsGuest}
            >
              Continue as guest
            </button>
            {onClose !== undefined ? (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={onClose}
              >
                Close
              </button>
            ) : null}
          </div>
        </form>

        <div className="auth-fixtures" aria-label="Synthetic demo accounts">
          <p className="auth-fixtures__title">Synthetic demo accounts</p>
          <ul className="auth-fixtures__list">
            {SYNTHETIC_ACCOUNTS.map((account, index) => (
              <li key={account.user.id} className="auth-fixtures__item">
                <span className="auth-fixtures__meta">
                  <strong>{account.user.name}</strong> ({account.user.email}) ·
                  hint: <code>{account.demoPassphraseHint}</code>
                </span>
                <button
                  type="button"
                  className="btn btn--ghost auth-fixtures__fill"
                  onClick={() => handleFillSyntheticAccount(index)}
                >
                  Use {account.user.name.split(' ')[0]}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
