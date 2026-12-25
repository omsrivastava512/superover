import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthView } from '../src/components/AuthView';
import {
  authenticateFixture,
  type FanSession,
  GUEST_SESSION,
  SYNTHETIC_ACCOUNTS,
} from '../src/fan/authFixtures';

afterEach(() => {
  cleanup();
});

function StatefulAuthHarness({
  initialSession = GUEST_SESSION,
  onContinueAsGuest = vi.fn(),
  onClose,
}: {
  readonly initialSession?: FanSession;
  readonly onContinueAsGuest?: () => void;
  readonly onClose?: (() => void) | undefined;
}) {
  const [session, setSession] = useState<FanSession>(initialSession);
  return (
    <AuthView
      session={session}
      onSessionChange={setSession}
      onContinueAsGuest={onContinueAsGuest}
      onClose={onClose}
    />
  );
}

describe('authenticateFixture', () => {
  it('returns matching synthetic account on valid sign-in without mutating input', () => {
    const input = {
      email: '  ANANYA@demo.krikbuzz.local  ',
      password: 'demo-pass-1',
    };
    const snapshot = { ...input };

    const result = authenticateFixture('signin', input, 'success');

    expect(input).toEqual(snapshot);
    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect(result.session).toEqual({
        status: 'signed-in',
        user: SYNTHETIC_ACCOUNTS[0]?.user,
      });
    }
  });

  it('returns validation errors for missing fields and short passphrase', () => {
    const result = authenticateFixture(
      'signup',
      { name: '   ', email: 'not-an-email', password: '123' },
      'success',
    );

    expect(result.status).toBe('validation-error');
    if (result.status === 'validation-error') {
      expect(result.fieldErrors.name).toBeDefined();
      expect(result.fieldErrors.email).toBeDefined();
      expect(result.fieldErrors.password).toMatch(/at least 6 characters/i);
    }
  });
});

describe('AuthView', () => {
  it('shows demo-only disclosure and accessible Sign in validation attributes', () => {
    const { container } = render(
      <AuthView
        session={GUEST_SESSION}
        onSessionChange={vi.fn()}
        onContinueAsGuest={vi.fn()}
      />,
    );

    expect(screen.getByTestId('auth-demo-badge')).toHaveTextContent('Demo session');
    expect(
      screen.getByText(/I03–I05 and B02 remain open/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Minimum 6 characters in this demo. Account rules stay open/i),
    ).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Email');
    const passwordInput = screen.getByLabelText('Passphrase');

    expect(emailInput.id).not.toBe('');
    expect(passwordInput.id).not.toBe('');
    expect(container.querySelector(`label[for="${emailInput.id}"]`)).not.toBeNull();
    expect(container.querySelector(`label[for="${passwordInput.id}"]`)).not.toBeNull();
    expect(emailInput).toHaveAttribute('autocomplete', 'off');
    expect(passwordInput).toHaveAttribute('autocomplete', 'off');

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    expect(passwordInput).toHaveAttribute('aria-invalid', 'true');

    const emailError = screen.getByTestId('auth-email-error');
    const passwordError = screen.getByTestId('auth-password-error');
    expect(emailInput.getAttribute('aria-describedby')).toContain(emailError.id);
    expect(passwordInput.getAttribute('aria-describedby')).toContain(passwordError.id);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Error:');
    expect(alert).not.toContainElement(emailInput);
  });

  it('supports switching to Sign up mode via tab click and arrow keys with name validation', () => {
    render(
      <AuthView
        session={GUEST_SESSION}
        onSessionChange={vi.fn()}
        onContinueAsGuest={vi.fn()}
      />,
    );

    const signinTab = screen.getByRole('tab', { name: 'Sign in' });
    const signupTab = screen.getByRole('tab', { name: 'Sign up' });

    expect(signinTab).toHaveAttribute('aria-selected', 'true');
    expect(signupTab).toHaveAttribute('aria-selected', 'false');

    signinTab.focus();
    fireEvent.keyDown(signinTab, { key: 'ArrowRight' });

    expect(signupTab).toHaveAttribute('aria-selected', 'true');
    expect(signupTab).toHaveFocus();

    const nameInput = screen.getByLabelText('Display name');
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'meera@demo.krikbuzz.local' },
    });
    fireEvent.change(screen.getByLabelText('Passphrase'), {
      target: { value: 'demo-pass' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    const nameError = screen.getByTestId('auth-name-error');
    expect(nameInput.getAttribute('aria-describedby')).toBe(nameError.id);
  });

  it('triggers onContinueAsGuest from Continue as guest button', () => {
    const onContinueAsGuest = vi.fn();

    render(
      <AuthView
        session={GUEST_SESSION}
        onSessionChange={vi.fn()}
        onContinueAsGuest={onContinueAsGuest}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' }));
    expect(onContinueAsGuest).toHaveBeenCalledTimes(1);
  });

  it('renders submitting state with disabled button and polite status text', () => {
    render(
      <AuthView
        session={GUEST_SESSION}
        onSessionChange={vi.fn()}
        onContinueAsGuest={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Demo tools · Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Use Ananya' }));
    fireEvent.change(screen.getByLabelText('Demo outcome'), {
      target: { value: 'submitting' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    const submitButton = screen.getByRole('button', { name: 'Submitting…' });
    expect(submitButton).toBeDisabled();

    const status = screen.getByTestId('auth-status-message');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Checking demo fixture session…');

    // Changing outcome clears submitting lock so reviewers can inspect another state.
    fireEvent.change(screen.getByLabelText('Demo outcome'), {
      target: { value: 'success' },
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('renders fixture error state as non-color-only alert', () => {
    render(
      <AuthView
        session={GUEST_SESSION}
        onSessionChange={vi.fn()}
        onContinueAsGuest={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Demo tools · Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Use Rohan' }));
    fireEvent.change(screen.getByLabelText('Demo outcome'), {
      target: { value: 'error' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = screen.getByTestId('auth-error-alert');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent('Error:');
    expect(alert).toHaveTextContent('Demo fixture error: sign-in failed.');
  });

  it('completes sign-in flow to signed-in fan view and signs out back to guest', () => {
    const onClose = vi.fn();
    render(<StatefulAuthHarness onClose={onClose} />);

    fireEvent.click(screen.getByText('Demo tools · Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Use Ananya' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    const profile = screen.getByTestId('auth-signed-in');
    expect(profile).toHaveTextContent('Ananya Rao');
    expect(profile).toHaveTextContent('ananya@demo.krikbuzz.local');
    expect(screen.getByTestId('auth-role-badge')).toHaveTextContent('Role: fan');

    fireEvent.click(screen.getByRole('button', { name: 'Return to match' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('tab', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByTestId('auth-signed-in')).not.toBeInTheDocument();
  });

  it('scopes aria-live strictly to feedback messages and never wraps the auth section', () => {
    const { container } = render(
      <AuthView
        session={GUEST_SESSION}
        onSessionChange={vi.fn()}
        onContinueAsGuest={vi.fn()}
      />,
    );

    const section = screen.getByRole('region', { name: 'Fan account' });
    expect(section.closest('[aria-live]')).toBeNull();
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(0);
  });
});
