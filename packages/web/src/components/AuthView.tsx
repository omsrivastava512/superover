import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import {
  authenticateFixture,
  DEMO_MIN_PASSWORD_LENGTH,
  type AuthFieldErrors,
  type AuthMode,
  type AuthOutcome,
  type FanSession,
  type FanUser,
  GUEST_SESSION,
  SYNTHETIC_ACCOUNTS,
} from '../fan/authFixtures';
import '../styles/auth.css';

export interface AuthViewProps {
  readonly session: FanSession;
  readonly apiBaseUrl?: string | undefined;
  readonly onSessionChange: (session: FanSession) => void;
  readonly onContinueAsGuest: () => void;
  readonly onClose?: (() => void) | undefined;
  readonly initialMode?: AuthMode | undefined;
  /** Demo fixture outcome for exercising submitting and error states. */
  readonly scriptedOutcome?: AuthOutcome | undefined;
  readonly showDemoTools?: boolean | undefined;
}

const AUTH_MODES: readonly AuthMode[] = ['signin', 'signup'];
const AUTH_ERRORS: Readonly<Partial<Record<number, string>>> = {
  400: 'Check the account details and try again.',
  401: 'Invalid email or passphrase.',
  409: 'An account already exists for this email.',
  413: 'The account details are too long.',
  429: 'Too many attempts. Try again later.',
};
const AUTH_UNAVAILABLE = 'Authentication is unavailable. Try again later.';
const DEMO_OUTCOMES = [
  { value: 'success', label: 'Success' },
  { value: 'submitting', label: 'Submitting' },
  { value: 'error', label: 'Fixture error' },
] as const;

export function AuthView({
  session,
  apiBaseUrl,
  onSessionChange,
  onContinueAsGuest,
  onClose,
  initialMode = 'signin',
  scriptedOutcome = 'success',
  showDemoTools = false,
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

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [demoOutcome, setDemoOutcome] = useState<AuthOutcome | undefined>();
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const pendingRequest = useRef<AbortController | null>(null);

  useEffect(() => () => pendingRequest.current?.abort(), []);

  const resetFeedback = () => {
    setFieldErrors({});
    setIsSubmitting(false);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleModeChange = (nextMode: AuthMode) => {
    if (nextMode === mode || pendingRequest.current !== null) {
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (apiBaseUrl !== undefined) {
      if (pendingRequest.current !== null) return;
      const request = new AbortController();
      pendingRequest.current = request;
      setFieldErrors({});
      setIsSubmitting(true);
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const signup = mode === 'signup';
        const response = await fetch(`${apiBaseUrl}/api/auth/${signup ? 'signup' : 'login'}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(signup ? { name, email, password } : { email, password }),
          signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (!response.ok) {
          setErrorMessage(AUTH_ERRORS[response.status] ?? AUTH_UNAVAILABLE);
          return;
        }
        const result = (await response.json()) as { token?: string; user?: FanUser } | null;
        if (request.signal.aborted) return;
        const user = result?.user;
        if (typeof result?.token !== 'string' || !result.token.trim() ||
          typeof user?.id !== 'string' || !user.id ||
          typeof user.name !== 'string' || !user.name ||
          typeof user.email !== 'string' || !user.email ||
          (user.role !== 'fan' && user.role !== 'admin')) {
          setErrorMessage(AUTH_UNAVAILABLE);
          return;
        }
        setPassword('');
        setStatusMessage(`Signed in as ${user.name}.`);
        onSessionChange({ status: 'signed-in', token: result.token, user });
      } catch {
        if (!request.signal.aborted) setErrorMessage(AUTH_UNAVAILABLE);
      } finally {
        pendingRequest.current = null;
        if (!request.signal.aborted) setIsSubmitting(false);
      }
      return;
    }

    const result = authenticateFixture(
      mode,
      { name, email, password },
      demoOutcome ?? scriptedOutcome,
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
    setStatusMessage(`Signed in as ${result.session.user.name}.`);
    onSessionChange(result.session);
  };

  const handleSignOut = () => {
    resetFeedback();
    setPassword('');
    onSessionChange(GUEST_SESSION);
  };

  const showPasswordHint = apiBaseUrl === undefined || mode === 'signup';
  const passwordDescribedBy = fieldErrors.password !== undefined
    ? `${passwordHintId} ${passwordErrorId}`
    : showPasswordHint ? passwordHintId : undefined;

  if (session.status === 'signed-in') {
    // Live shows name, email and one role badge; the extra lines are demo-only.
    const isDemo = apiBaseUrl === undefined;
    return (
      <section className="card auth-card" aria-labelledby={headingId}>
        <div className="auth-card__header">
          <h2 id={headingId} className="auth-card__title">
            Signed in
          </h2>
          <span className="auth-badge auth-badge--fan" data-testid="auth-demo-badge">
            {session.user.role === 'admin' ? 'Admin' : 'Fan'}
          </span>
        </div>

        <div className="auth-profile" data-testid="auth-signed-in">
          <div className="auth-profile__identity">
            <p className="auth-profile__name">{session.user.name}</p>
            <p className="auth-profile__email">{session.user.email}</p>
          </div>
          {isDemo ? (
            <span className="auth-role-badge" data-testid="auth-role-badge">
              Role: {session.user.role}
            </span>
          ) : null}
        </div>

        {isDemo && statusMessage !== null ? (
          <p className="auth-feedback auth-feedback--info" aria-live="polite">
            {statusMessage}
          </p>
        ) : null}

        <div className="auth-actions">
          <button
            type="button"
            className="btn btn--action"
            onClick={onClose ?? onContinueAsGuest}
          >
            Return to match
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
      <div className="auth-card__header">
        <h2 id={headingId} className="auth-card__title">
          Fan account
        </h2>
      </div>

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
              Passphrase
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
            {showPasswordHint ? (
              <p id={passwordHintId} className="auth-field-hint">
                Minimum {DEMO_MIN_PASSWORD_LENGTH} characters.
              </p>
            ) : null}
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
              className="btn btn--action"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Submitting…'
                : mode === 'signin'
                  ? 'Sign in'
                  : 'Create account'}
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
                Back to match
              </button>
            ) : null}
          </div>
        </form>
      </div>

      {showDemoTools ? (
        <details className="demo auth-demo">
          <summary>Demo tools · Auth</summary>
          <div className="demo__body demo__body--single">
            <div className="demo__group" role="group" aria-label="Demo accounts">
              <span className="demo__label">Autofill</span>
              <div className="demo__actions demo__actions--columns">
                {SYNTHETIC_ACCOUNTS.map((account) => (
                  <button
                    key={account.user.id}
                    type="button"
                    className="btn btn--secondary demo__btn"
                    onClick={() => {
                      setName(account.user.name);
                      setEmail(account.user.email);
                      setPassword(account.demoPassphraseHint);
                      resetFeedback();
                    }}
                  >
                    Use {account.user.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
            <div className="demo__group" role="group" aria-label="Demo outcome">
              <span className="demo__label">Demo outcome</span>
              <div className="demo__actions demo__actions--columns">
                {DEMO_OUTCOMES.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    className="btn btn--secondary demo__btn"
                    aria-pressed={(demoOutcome ?? scriptedOutcome) === value}
                    onClick={() => {
                      if (value === (demoOutcome ?? scriptedOutcome)) {
                        return;
                      }
                      setDemoOutcome(value);
                      resetFeedback();
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </details>
      ) : null}
    </section>
  );
}
