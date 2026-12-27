import type { IncomingMessage, ServerResponse } from 'node:http';
import { AuthError, type AuthProvider } from './provider.js';
import type { Profiles } from './profiles.js';
import { createLimiter, readCredentials } from './input.js';

export interface AuthOptions {
  provider: AuthProvider;
  profiles: Profiles;
  render?: boolean;
}

const requests = new WeakMap<IncomingMessage, AuthOptions>();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const jwt = /^[\w-]+\.[\w-]+\.[\w-]+$/;

function respond(res: ServerResponse, status: number, body: object) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function reject(res: ServerResponse, error: unknown) {
  const errors = {
    400: 'Invalid request',
    401: 'Invalid credentials',
    409: 'Account already exists',
    413: 'Request too large',
    429: 'Too many requests',
    503: 'Authentication unavailable',
  };
  const status = error instanceof AuthError ? error.status : 503;
  if (status === 413) res.setHeader('Connection', 'close');
  respond(res, status, { error: errors[status] });
}

async function authenticate(auth: AuthOptions, token: string, exchange?: 'signup' | 'login') {
  if (!jwt.test(token)) throw new AuthError(401);
  const payload = token.split('.')[1]!;
  let sessionId: unknown;
  let exp: unknown;
  try {
    ({ session_id: sessionId, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
      session_id?: unknown;
      exp?: unknown;
    });
  } catch {
    throw new AuthError(401);
  }
  if (typeof sessionId !== 'string' || !uuid.test(sessionId)) throw new AuthError(401);
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp * 1000 <= Date.now()) {
    throw new AuthError(401);
  }
  const account = await auth.provider.verify(token);
  if (!uuid.test(account.id)) throw new AuthError(503);
  const current = await auth.profiles.activeRole(account.id, sessionId);
  if (!current) throw new AuthError(401);
  const role = current === 'admin' && account.role === 'admin' ? 'admin' : 'fan';
  if (exchange === 'signup' && role !== 'fan') throw new AuthError(503);

  let name = await auth.profiles.findName(account.id);
  if (name === null && exchange && account.name) {
    await auth.profiles.insert({ ...account, role });
    name = await auth.profiles.findName(account.id);
  }
  if (!name?.trim()) throw new AuthError(503);
  return { userId: account.id, email: account.email, name, role };
}

export async function requireAuth(req: IncomingMessage, res: ServerResponse) {
  try {
    const token = /^Bearer ([\w.-]+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new AuthError(401);
    const auth = requests.get(req);
    if (!auth) throw new AuthError(503);
    return await authenticate(auth, token);
  } catch (error) {
    reject(res, error);
    return null;
  }
}

export async function requireAdmin(req: IncomingMessage, res: ServerResponse) {
  const user = await requireAuth(req, res);
  if (!user || user.role === 'admin') return user;
  respond(res, 403, { error: 'Admin required' });
  return null;
}

export function createAuthHandler(auth?: AuthOptions) {
  const limit = createLimiter(auth?.render);
  return async (req: IncomingMessage, res: ServerResponse, path: string) => {
    if (auth) requests.set(req, auth);
    if (req.method !== 'POST' || (path !== '/api/auth/signup' && path !== '/api/auth/login')) {
      return false;
    }
    try {
      if (!auth) throw new AuthError(503);
      const signup = path === '/api/auth/signup';
      const { email, password, name } = await readCredentials(req, signup);
      limit(req, email, signup);
      const token = await auth.provider.exchange(email, password, name);
      const { userId, ...user } = await authenticate(auth, token, signup ? 'signup' : 'login');
      respond(res, signup ? 201 : 200, { token, user: { id: userId, ...user } });
    } catch (error) {
      reject(res, error);
    }
    return true;
  };
}
