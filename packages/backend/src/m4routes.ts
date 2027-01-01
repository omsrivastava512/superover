/**
 * M4 (Predictions & Leaderboard) route-layer contract.
 *
 * Wire record types mirror the agreed Postgres-side contract that Agent A
 * implements in `./predictions.js` (`PredictionRecord`, `CurrentPredictionState`,
 * `LeaderboardRow`, `SubmitOutcome`). `server.ts` adapts Agent A's
 * `submitPrediction` / `getCurrentPredictionState` / `getLeaderboard` into an
 * `M4Backend` bound to the Postgres store's reader pool. The route layer
 * (`httpApp.ts`) depends only on `M4Backend` — it never sees a pool handle.
 *
 * When the running store is not Postgres-backed (local JSON-feed mode) there
 * is no `M4Backend` and all three M4 routes answer 503 `M4_UNAVAILABLE`.
 *
 * API innings mapping (contract): apiInnings = 2*(cycleNum-1)+localInnings
 * (cycle 1 -> 1,2; cycle 2 -> 3,4).
 */

export type Bucket = '0-5' | '6-10' | '11+';

export const BUCKETS: readonly Bucket[] = ['0-5', '6-10', '11+'];

/** Overs per innings in this 5-over format: over index is 1-based, 1..5. */
export const MIN_OVER = 1;
export const MAX_OVER = 5;

export interface PredictionRecord {
  readonly innings: number;
  readonly over: number;
  readonly bucket: Bucket;
  readonly status: 'accepted' | 'locked' | 'settled' | 'voided';
  readonly pointsAwarded: number | null;
  readonly actualRuns: number | null;
}

export interface CurrentPredictionState {
  readonly eligibleTarget: { readonly innings: number; readonly over: number } | null;
  readonly submissionsOpen: boolean;
  readonly myPrediction: PredictionRecord | null;
  readonly lockedPrediction: PredictionRecord | null;
  readonly settled: readonly PredictionRecord[];
}

export interface LeaderboardRow {
  readonly rank: number;
  readonly name: string;
  readonly points: number;
}

export interface SubmitOutcome {
  readonly kind: 'created' | 'existing' | 'conflict' | 'rejected';
  readonly code?: 'INVALID' | 'STALE_TARGET' | 'NOT_ELIGIBLE' | 'DUPLICATE_CONFLICT' | undefined;
  readonly prediction?: PredictionRecord | undefined;
  readonly message?: string | undefined;
}

/**
 * Authenticated, store-bound M4 backend built once per process in
 * `server.ts` from Agent A's functions and the Postgres store's reader pool.
 * No pool handle leaks into the route layer.
 */
export interface M4Backend {
  readonly submitPrediction: (
    matchId: string,
    fanId: string,
    apiInnings: number,
    over: number,
    bucket: Bucket,
  ) => Promise<SubmitOutcome>;
  readonly getCurrentPredictionState: (
    matchId: string,
    fanId: string | null,
  ) => Promise<CurrentPredictionState>;
  readonly getLeaderboard: (matchId: string) => Promise<LeaderboardRow[]>;
}

export interface ParsedPredictionBody {
  readonly innings: number;
  readonly over: number;
  readonly bucket: Bucket;
}

/**
 * Strictly validate the raw POST body against the exact M4 request shape
 * `{innings: integer >= 1, over: integer 1..5, bucket: "0-5"|"6-10"|"11+"}`.
 *
 * Returns the parsed body, or `null` when: the body is not a plain object;
 * a field is missing; an unknown/extra key is present; a field is badly
 * typed; the bucket is not one of the three strings; or `over` is outside
 * 1..5. `innings` must be an integer >= 1 — the semantic
 * "in the current cycle range" check is the backend's NOT_ELIGIBLE /
 * STALE_TARGET job, not the route layer's.
 */
export function parsePredictionBody(raw: unknown): ParsedPredictionBody | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  const keySet = new Set(keys);
  if (keys.length !== 3 || !keySet.has('innings') || !keySet.has('over') || !keySet.has('bucket')) {
    return null;
  }
  const { innings, over, bucket } = obj;
  if (typeof innings !== 'number' || !Number.isInteger(innings) || innings < 1) return null;
  if (typeof over !== 'number' || !Number.isInteger(over) || over < MIN_OVER || over > MAX_OVER) {
    return null;
  }
  if (typeof bucket !== 'string' || !(BUCKETS as readonly string[]).includes(bucket)) return null;
  return { innings, over, bucket: bucket as Bucket };
}
