export type FanUser = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: 'fan';
};

export type FanSession =
  | { readonly status: 'guest' }
  | { readonly status: 'signed-in'; readonly user: FanUser };

export type AuthMode = 'signin' | 'signup';

export type AuthOutcome = 'success' | 'submitting' | 'error';

export interface SyntheticAccount {
  readonly user: FanUser;
  readonly demoPassphraseHint: string;
}

export interface AuthInput {
  readonly name?: string | undefined;
  readonly email: string;
  readonly password: string;
}

export interface AuthFieldErrors {
  readonly name?: string | undefined;
  readonly email?: string | undefined;
  readonly password?: string | undefined;
}

export type AuthResult =
  | {
      readonly status: 'success';
      readonly session: { readonly status: 'signed-in'; readonly user: FanUser };
    }
  | {
      readonly status: 'submitting';
      readonly message: string;
    }
  | {
      readonly status: 'validation-error';
      readonly fieldErrors: AuthFieldErrors;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly message: string;
    };

export const GUEST_SESSION: FanSession = { status: 'guest' };

/**
 * Placeholder only: account validation rules remain open under registry item I03.
 */
export const DEMO_MIN_PASSWORD_LENGTH = 6;

export const SYNTHETIC_ACCOUNTS: readonly SyntheticAccount[] = [
  {
    user: {
      id: 'fan-demo-ananya',
      name: 'Ananya Rao',
      email: 'ananya@demo.krikbuzz.local',
      role: 'fan',
    },
    demoPassphraseHint: 'demo-pass-1',
  },
  {
    user: {
      id: 'fan-demo-rohan',
      name: 'Rohan Kulkarni',
      email: 'rohan@demo.krikbuzz.local',
      role: 'fan',
    },
    demoPassphraseHint: 'demo-pass-2',
  },
];

const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function buildSyntheticId(email: string): string {
  const slug = email
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug.length > 0 ? `fan-demo-${slug}` : 'fan-demo-guest';
}

function deriveNameFromEmail(email: string): string {
  const localPart = email.split('@')[0] ?? 'fan';
  const cleaned = localPart.replace(/[._-]+/g, ' ').trim();
  if (cleaned.length === 0) {
    return 'Demo Fan';
  }
  return cleaned
    .split(/\s+/)
    .map((segment) => {
      const first = segment.charAt(0).toUpperCase();
      return `${first}${segment.slice(1)}`;
    })
    .join(' ');
}

export function validateAuthInput(
  mode: AuthMode,
  input: AuthInput,
): AuthFieldErrors {
  const trimmedEmail = input.email.trim();
  const trimmedName = (input.name ?? '').trim();

  const nameError =
    mode === 'signup' && trimmedName.length === 0
      ? 'Enter a display name for the demo profile.'
      : undefined;

  let emailError: string | undefined;
  if (trimmedEmail.length === 0) {
    emailError = 'Enter a demo email address.';
  } else if (!BASIC_EMAIL_PATTERN.test(trimmedEmail)) {
    emailError = 'Enter a valid email format (for example, fan@demo.krikbuzz.local).';
  }

  let passwordError: string | undefined;
  if (input.password.length === 0) {
    passwordError = 'Enter a demo passphrase (not verified against any server).';
  } else if (input.password.length < DEMO_MIN_PASSWORD_LENGTH) {
    passwordError = `Use at least ${DEMO_MIN_PASSWORD_LENGTH} characters (demo-only placeholder; I03 is open).`;
  }

  return {
    ...(nameError !== undefined ? { name: nameError } : {}),
    ...(emailError !== undefined ? { email: emailError } : {}),
    ...(passwordError !== undefined ? { password: passwordError } : {}),
  };
}

export function hasFieldErrors(errors: AuthFieldErrors): boolean {
  return (
    errors.name !== undefined ||
    errors.email !== undefined ||
    errors.password !== undefined
  );
}

/**
 * Deterministic in-memory fixture authentication.
 * Does not mutate inputs, read wall-clock time, use Math.random, or call any network service.
 */
export function authenticateFixture(
  mode: AuthMode,
  input: AuthInput,
  scriptedOutcome: AuthOutcome,
): AuthResult {
  const fieldErrors = validateAuthInput(mode, input);
  if (hasFieldErrors(fieldErrors)) {
    return {
      status: 'validation-error',
      fieldErrors,
      message: 'Fix the highlighted fields before continuing.',
    };
  }

  if (scriptedOutcome === 'submitting') {
    return {
      status: 'submitting',
      message:
        mode === 'signin'
          ? 'Checking demo fixture session…'
          : 'Creating synthetic demo profile…',
    };
  }

  if (scriptedOutcome === 'error') {
    return {
      status: 'error',
      message:
        mode === 'signin'
          ? 'Demo fixture error: sign-in failed. No real credentials were checked.'
          : 'Demo fixture error: sign-up could not be completed. No account was created.',
    };
  }

  const normalizedEmail = normalizeEmail(input.email);

  if (mode === 'signin') {
    const matched = SYNTHETIC_ACCOUNTS.find(
      (account) => normalizeEmail(account.user.email) === normalizedEmail,
    );
    const user: FanUser = matched
      ? matched.user
      : {
          id: buildSyntheticId(normalizedEmail),
          name: deriveNameFromEmail(normalizedEmail),
          email: normalizedEmail,
          role: 'fan',
        };
    return {
      status: 'success',
      session: { status: 'signed-in', user },
    };
  }

  const trimmedName = (input.name ?? '').trim();
  const user: FanUser = {
    id: buildSyntheticId(normalizedEmail),
    name: trimmedName,
    email: normalizedEmail,
    role: 'fan',
  };

  return {
    status: 'success',
    session: { status: 'signed-in', user },
  };
}
