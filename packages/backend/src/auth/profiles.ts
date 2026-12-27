import type { Pool } from 'pg';
import type { Account } from './provider.js';

export interface Profiles {
  activeRole(userId: string, sessionId: string): Promise<Account['role'] | null>;
  findName(userId: string): Promise<string | null>;
  insert(account: Account): Promise<void>;
}

export function postgresProfiles(pool: Pool): Profiles {
  return {
    async activeRole(userId, sessionId) {
      const { rows } = await pool.query<{ role: string | null }>(`
        SELECT u.raw_app_meta_data->>'role' AS role
        FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
        WHERE s.id = $1 AND s.user_id = $2
          AND (s.not_after IS NULL OR s.not_after > now())`, [sessionId, userId]);
      if (!rows[0]) return null;
      return rows[0].role === 'admin' ? 'admin' : 'fan';
    },
    async findName(userId) {
      const { rows } = await pool.query<{ name: string }>(
        'SELECT name FROM public.users WHERE id = $1', [userId],
      );
      return rows[0]?.name ?? null;
    },
    async insert(account) {
      await pool.query(`
        INSERT INTO public.users (id, email, name, role)
        VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
        [account.id, account.email, account.name, account.role]);
    },
  };
}
