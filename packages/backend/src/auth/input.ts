import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { AuthError } from './provider.js';

const maxBytes = 16 * 1024;

export async function readCredentials(req: IncomingMessage, signup: boolean) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) throw new AuthError(413);
    chunks.push(chunk);
  }
  let input;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new AuthError(400);
  }
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = input?.password;
  const name = signup && typeof input?.name === 'string' ? input.name.trim() : undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.includes('\0') ||
      typeof password !== 'string' || !password) {
    throw new AuthError(400);
  }
  if (signup && (!name || name.includes('\0') || Array.from(password).length < 6 || !password.trim())) {
    throw new AuthError(400);
  }
  return { email, password, name };
}

export function createLimiter(render = false) {
  const windows = new Map<string, { count: number; expires: number }>();
  const duration = 15 * 60 * 1000;

  function consume(key: string, max: number, now: number) {
    const entry = windows.get(key);
    if (entry) {
      if (entry.count >= max) throw new AuthError(429);
      entry.count++;
    } else {
      windows.set(key, { count: 1, expires: now + duration });
    }
  }

  return (req: IncomingMessage, email: string, signup: boolean) => {
    const now = Date.now();
    for (const [key, entry] of windows) {
      if (entry.expires > now) break;
      windows.delete(key);
    }
    const header = req.headers['x-forwarded-for'];
    const forwarded = typeof header === 'string' ? header.split(',')[0]?.trim() : undefined;
    const client = render && forwarded && isIP(forwarded) ? forwarded : req.socket.remoteAddress;
    const prefix = signup ? 'signup:' : 'login:';
    consume(prefix + 'ip:' + client, signup ? 5 : 20, now);
    consume(prefix + 'email:' + email, signup ? 3 : 5, now);
  };
}
