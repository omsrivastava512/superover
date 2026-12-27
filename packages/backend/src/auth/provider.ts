export interface Account {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface AuthProvider {
  exchange(email: string, password: string, name?: string): Promise<string>;
  verify(token: string): Promise<Account>;
}

export class AuthError extends Error {
  constructor(readonly status: 400 | 401 | 409 | 413 | 429 | 503) {
    super('Authentication failed');
  }
}

export function supabaseAuth(url: string, key: string): AuthProvider {
  const base = new URL(url);
  if (base.protocol !== 'https:' || base.username || base.password || base.href !== base.origin + '/') {
    throw new Error('Invalid Supabase URL');
  }

  async function request(path: string, body?: string, token?: string) {
    const response = await fetch(base.origin + '/auth/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        apikey: key,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(body ? { body } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 429) throw new AuthError(429);
    if (response.status >= 500) throw new AuthError(503);
    if (token && [400, 401, 403, 404].includes(response.status)) throw new AuthError(401);
    const data = await response.json() as {
      code?: string | number;
      error_code?: string;
      access_token?: unknown;
      id?: unknown;
      email?: unknown;
      user_metadata?: { name?: unknown };
      app_metadata?: { role?: unknown };
    };
    if (!response.ok) {
      const code = data?.error_code ?? (typeof data?.code === 'string' ? data.code : '');
      if (path === 'signup') {
        if (code === 'user_already_exists' || code === 'email_exists') throw new AuthError(409);
        if (['weak_password', 'email_address_invalid', 'validation_failed'].includes(code)) {
          throw new AuthError(400);
        }
      }
      if (code === 'invalid_credentials' || code === 'email_not_confirmed') throw new AuthError(401);
      throw new AuthError(503);
    }
    return data;
  }

  return {
    async exchange(email, password, name) {
      const data = name === undefined
        ? await request('token?grant_type=password', JSON.stringify({ email, password }))
        : await request('signup', JSON.stringify({ email, password, data: { name } }));
      if (typeof data?.access_token !== 'string' || !data.access_token) throw new AuthError(503);
      return data.access_token;
    },
    async verify(token) {
      const user = await request('user', undefined, token);
      if (typeof user?.id !== 'string' || typeof user.email !== 'string' || !user.email) {
        throw new AuthError(503);
      }
      const name = user.user_metadata?.name;
      return {
        id: user.id,
        email: user.email,
        name: typeof name === 'string' ? name.trim() : '',
        role: user.app_metadata?.role === 'admin' ? 'admin' : 'fan',
      };
    },
  };
}
