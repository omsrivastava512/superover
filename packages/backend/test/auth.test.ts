import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAuthHandler, requireAdmin, requireAuth } from '../src/auth/index.js';
import { AuthError, supabaseAuth, type Account } from '../src/auth/provider.js';
import { createHttpHandler } from '../src/httpApp.js';
import { JsonFileStore } from '../src/store.js';

const email = 'fan@example.test';
const name = 'Fan';
const origin = 'https://frontend.example.test';
let server: Server;
let store: JsonFileStore;
let dataDir: string;
let base: string;
let account: Account;
let sessionId: string;
let token: string;
let password: string;
let registered: boolean;
let profile: Account | undefined;
let active: boolean;
let databaseRole: Account['role'];

const provider = {
  exchange: vi.fn(async (address: string, secret: string, displayName?: string) => {
    if (displayName !== undefined) {
      if (registered) throw new AuthError(409);
      registered = true;
      account.name = displayName;
    }
    if (!registered || address !== email || secret !== password) throw new AuthError(401);
    return token;
  }),
  verify: vi.fn(async (value: string) => {
    if (value !== token) throw new AuthError(401);
    return account;
  }),
};

const profiles = {
  activeRole: vi.fn(async (id: string, session: string) =>
    active && id === account.id && session === sessionId ? databaseRole : null),
  findName: vi.fn(async (id: string) => profile?.id === id ? profile.name : null),
  insert: vi.fn(async (user: Account) => { profile ??= user; }),
};

beforeEach(async () => {
  vi.clearAllMocks();
  registered = false;
  profile = undefined;
  active = true;
  databaseRole = 'fan';
  account = { id: randomUUID(), name, email, role: 'fan' };
  sessionId = randomUUID();
  password = ' ' + randomUUID() + ' ';
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  token = [randomUUID(), Buffer.from(JSON.stringify({ session_id: sessionId, exp: futureExp })).toString('base64url'), randomUUID()].join('.');
  const auth = { provider, profiles, render: true };
  dataDir = mkdtempSync(join(tmpdir(), 'krikbuzz-auth-'));
  store = new JsonFileStore(dataDir);
  const http = createHttpHandler({ auth, frontendOrigin: origin, store,
    validMatchIds: new Set(['demo']), getHealth: () => ({ ok: true }) });
  const bind = createAuthHandler(auth);
  server = createServer(async (req, res) => {
    if (req.url !== '/fan' && req.url !== '/admin') return http(req, res);
    await bind(req, res, req.url);
    const user = await (req.url === '/admin' ? requireAdmin : requireAuth)(req, res);
    if (user) res.end(JSON.stringify(user));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing address');
  base = 'http://127.0.0.1:' + address.port;
});

afterEach(async () => {
  vi.unstubAllGlobals();
  server.close();
  await once(server, 'close');
  store.close();
  rmSync(dataDir, { recursive: true, force: true });
});

function post(path: string, data: unknown, ip = '192.0.2.1') {
  return fetch(base + '/api/auth/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip + ', 192.0.2.250', origin },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  });
}

function signup() {
  return post('signup', { email: ' FAN@EXAMPLE.TEST ', password, name: ' Fan ', role: 'admin',
    app_metadata: { role: 'admin' }, user_metadata: { role: 'admin' } });
}

function gate(path: string, authorization = 'Bearer ' + token) {
  return fetch(base + '/' + path, { headers: { authorization } });
}

it('returns only safe fields and preserves password bytes', async () => {
  const created = await signup();
  expect(created.status).toBe(201);
  expect(created.headers.get('access-control-allow-origin')).toBe(origin);
  expect(created.headers.get('cache-control')).toBe('no-store');
  expect(provider.exchange).toHaveBeenCalledWith(email, password, name);
  expect(await created.json()).toEqual({ token, user: account });
  const login = await post('login', { email, password, role: 'admin' });
  expect(login.status).toBe(200);
  expect(await login.json()).toEqual({ token, user: account });
  expect(profiles.insert).toHaveBeenCalledTimes(1);
  expect(await (await gate('fan')).json()).toEqual({ userId: account.id, email, name, role: 'fan' });
});

it('rejects concurrent case variants without replacing the profile', async () => {
  const results = await Promise.all([signup(), post('signup', { email, password, name: 'Other' })]);
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  expect(profiles.insert).toHaveBeenCalledTimes(1);
  expect(profile?.name).toBe(account.name);
});

it('uses identical failures for unknown addresses and wrong passwords', async () => {
  registered = true;
  const wrong = await post('login', { email, password: password.trim() });
  const unknown = await post('login', { email: 'other@example.test', password });
  expect([wrong.status, unknown.status]).toEqual([401, 401]);
  expect(await wrong.json()).toEqual(await unknown.json());
});

it('repairs the profile on login after a failed write', async () => {
  profiles.insert.mockRejectedValueOnce(new Error('Unavailable'));
  const failed = await signup();
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: 'Authentication unavailable' });
  expect((await gate('fan')).status).toBe(503);
  expect((await post('login', { email, password })).status).toBe(200);
  expect(profile).toEqual(account);
});

it('rejects bad input and oversized streams before contacting Auth', async () => {
  for (const data of ['{', null, { email, password, name: '  ' }, { email, name, password: 'short' },
    { email, name, password: '      ' }, { email: 'invalid', name, password }]) {
    expect((await post('signup', data)).status).toBe(400);
  }
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(Buffer.alloc(16384));
      controller.enqueue(Buffer.alloc(1));
      controller.close();
    },
  });
  const response = await fetch(base + '/api/auth/signup', { method: 'POST', body: stream, duplex: 'half' } as RequestInit);
  expect(response.status).toBe(413);
  expect(provider.exchange).not.toHaveBeenCalled();
});

it('accepts exactly 16 KiB and the six-character signup minimum', async () => {
  password = randomUUID().slice(0, 6);
  const body = JSON.stringify({ email, password, name });
  expect((await post('signup', body.padEnd(16384))).status).toBe(201);
});

it('restricts preflight origins and allows bearer requests', async () => {
  for (const value of [origin, 'http://localhost:5173', 'http://127.0.0.1:5173', origin + '.evil.test']) {
    const response = await fetch(base + '/api/auth/login', { method: 'OPTIONS', headers: { origin: value } });
    expect(response.status).toBe(204);
    const allowed = !value.endsWith('.evil.test');
    expect(response.headers.get('access-control-allow-origin')).toBe(allowed ? value : null);
    if (allowed) {
      expect(response.headers.get('access-control-allow-methods')).toContain('POST');
      expect(response.headers.get('access-control-allow-headers')).toBe('Content-Type, Authorization');
    }
  }
});

it.each([['signup', 5, 3], ['login', 20, 5]] as const)('limits %s by IP and normalized account', async (path, clients, accounts) => {
  for (let i = 0; i < clients; i++) {
    const result = await post(path, { email: i + '@example.test', password, name });
    expect(result.status).not.toBe(429);
  }
  expect((await post(path, { email, password, name })).status).toBe(429);
  for (let i = 0; i < accounts; i++) {
    const result = await post(path, { email, password, name }, '192.0.2.' + (i + 2));
    expect(result.status).not.toBe(429);
  }
  expect((await post(path, { email: email.toUpperCase(), password, name }, '192.0.2.42')).status).toBe(429);
});

it('fails closed on missing, malformed, invalid, expired and revoked credentials', async () => {
  await signup();
  expect((await fetch(base + '/fan')).status).toBe(401);
  for (const value of ['Basic abc', 'Bearer invalid', 'Bearer ' + token + 'x']) {
    expect((await gate('admin', value)).status).toBe(401);
  }
  provider.verify.mockRejectedValueOnce(new AuthError(401));
  expect((await gate('fan')).status).toBe(401);
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const expiredPayload = Buffer.from(JSON.stringify({ session_id: sessionId, exp: Math.floor(Date.now() / 1000) - 10 })).toString('base64url');
  const expiredToken = [randomUUID(), expiredPayload, randomUUID()].join('.');
  expect((await gate('fan', 'Bearer ' + expiredToken)).status).toBe(401);
  const missingExpPayload = Buffer.from(JSON.stringify({ session_id: sessionId })).toString('base64url');
  const missingExpToken = [randomUUID(), missingExpPayload, randomUUID()].join('.');
  expect((await gate('fan', 'Bearer ' + missingExpToken)).status).toBe(401);
  const otherSession = Buffer.from(JSON.stringify({ session_id: randomUUID(), exp: futureExp })).toString('base64url');
  provider.verify.mockResolvedValueOnce(account);
  expect((await gate('fan', 'Bearer ' + randomUUID() + '.' + otherSession + '.' + randomUUID())).status).toBe(401);
  active = false;
  expect((await gate('fan')).status).toBe(401);
  expect(profiles.activeRole).toHaveBeenCalledWith(account.id, sessionId);
});

it('checks current privileges on every request with the same token', async () => {
  await signup();
  profile!.role = 'admin';
  expect((await gate('admin')).status).toBe(403);
  account.role = databaseRole = 'admin';
  expect((await gate('admin')).status).toBe(200);
  expect((await gate('fan')).status).toBe(200);
  account.role = 'fan';
  expect((await gate('admin')).status).toBe(403);
  account.role = 'admin';
  databaseRole = 'fan';
  expect((await gate('admin')).status).toBe(403);
  expect(await (await gate('fan')).json()).toEqual({ userId: account.id, email, name, role: 'fan' });
});

it('fails closed on provider and storage outages', async () => {
  provider.exchange.mockRejectedValueOnce(new Error('Timeout'));
  expect((await signup()).status).toBe(503);
  await signup();
  provider.verify.mockRejectedValueOnce(new Error('Unavailable'));
  expect((await gate('admin')).status).toBe(503);
  profiles.activeRole.mockRejectedValueOnce(new Error('Unavailable'));
  expect((await gate('fan')).status).toBe(503);
});

it('uses Supabase password endpoints and ignores user metadata roles', async () => {
  const call = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ access_token: token, refresh_token: randomUUID() }))
    .mockResolvedValueOnce(Response.json({ access_token: token }))
    .mockResolvedValueOnce(Response.json({ ...account, user_metadata: { name, role: 'admin' },
      app_metadata: { role: 'Admin' } }));
  vi.stubGlobal('fetch', call);
  const auth = supabaseAuth(origin, randomUUID());
  expect(await auth.exchange(email, password, name)).toBe(token);
  expect(await auth.exchange(email, password)).toBe(token);
  expect(await auth.verify(token)).toEqual(account);
  expect(call.mock.calls.map(([url]) => url)).toEqual([
    origin + '/auth/v1/signup', origin + '/auth/v1/token?grant_type=password', origin + '/auth/v1/user',
  ]);
  expect(JSON.parse(String(call.mock.calls[0]![1]!.body))).toEqual({ email, password, data: { name } });
  expect(JSON.parse(String(call.mock.calls[1]![1]!.body))).toEqual({ email, password });
  expect(new Headers(call.mock.calls[2]![1]!.headers).get('Authorization')).toBe('Bearer ' + token);
  expect(call.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
});

it('maps provider errors and rejects a signup without a session', async () => {
  const call = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ code: 'user_already_exists' }, { status: 422 }))
    .mockResolvedValueOnce(Response.json({ code: 400, error_code: 'invalid_credentials' }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ code: 400, error_code: 'email_address_invalid' }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ user: account }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }));
  vi.stubGlobal('fetch', call);
  const auth = supabaseAuth(origin, randomUUID());
  await expect(auth.exchange(email, password, name)).rejects.toMatchObject({ status: 409 });
  await expect(auth.exchange(email, password)).rejects.toMatchObject({ status: 401 });
  await expect(auth.exchange(email, password, name)).rejects.toMatchObject({ status: 400 });
  await expect(auth.exchange(email, password, name)).rejects.toMatchObject({ status: 503 });
  await expect(auth.verify(token)).rejects.toMatchObject({ status: 429 });
  await expect(auth.verify(token)).rejects.toMatchObject({ status: 503 });
});
