/**
 * M4 (Predictions & Leaderboard) Postgres-backed implementation.
 *
 * The three store-bound functions run real SQL against the Supabase V2 schema
 * (`predictions`, `match_cycles`, `seq_counters`, `users`). No schema changes.
 * The settlement/lock hooks (`settlePredictionsForOver`,
 * `voidUnreachedOversOfClosedInnings`) run inside `PostgresStore.commitBall`'s
 * existing writer transaction so that locking, settling and the simulator's
 * delivery write are atomic against each other.
 *
 * Contract (shared with `m4routes.ts`, do not change signatures without
 * re-coordination):
 * - Continuous API innings mapping: apiInnings = 2*(cycleNum-1)+localInnings
 *   (cycle 1 -> 1,2; cycle 2 -> 3,4; ...). The DB stores LOCAL innings (1|2)
 *   within a match cycle. Every API-facing record maps local -> continuous.
 * - Buckets: "0-5" | "6-10" | "11+" of total team runs in the predicted over,
 *   inclusive of extras (D09: `OverClosure.actualRuns` already includes extras).
 * - P04/P05: `submitPrediction` serializes on the match's `seq_counters` row
 *   (blocking `FOR UPDATE` — the same row `commitBall` updates first) so a
 *   submission cannot interleave with the lock/settle write of the target
 *   over. The fan's existing prediction is checked BEFORE eligibility so an
 *   identical retry (idempotent, including after the window locks and for an
 *   earlier cycle) returns the existing row.
 *
 * Void representation (per the V2 schema: the CHECK
 * `(settled_at IS NULL) = (actual_runs IS NULL)` forbids a settled-without-runs
 * row and there is no "voided" column): a target over that never started when
 * its innings ended is left UNSETTLED in the database (no fabricated points)
 * and is surfaced truthfully by `getCurrentPredictionState` as status "voided"
 * with pointsAwarded/actualRuns null. The void set is derived from committed
 * DELIVERIES (an over "started" when its first delivery committed, wide or
 * no-ball included), never from the legal-ball count — a winning wide at zero
 * legal balls still starts over 1.
 */
import type {
  Bucket,
  CurrentPredictionState,
  LeaderboardRow,
  PredictionRecord,
  SubmitOutcome,
} from './m4routes.js';

export {
  type Bucket,
  type CurrentPredictionState,
  type LeaderboardRow,
  type PredictionRecord,
  type SubmitOutcome,
} from './m4routes.js';

/**
 * The minimal async query surface the M4 read functions run against. The
 * Postgres store's reader `Pool` satisfies it directly (`QueryResult.rows`
 * is `unknown[]`); test fakes implement the same shape without `pg`.
 */
export interface M4PoolHandle {
  query(
    text: string,
    values?: readonly (string | number | boolean | null | undefined)[],
  ): Promise<{ readonly rows: unknown[]; readonly rowCount?: number | null }>;
}

/**
 * Query surface plus transaction support, needed by `submitPrediction`
 * (P04 serialization): an exclusive client with `BEGIN`/`COMMIT`/`ROLLBACK`
 * and `release(destroy?)`. `server.ts` satisfies this from `PostgresStore`'s
 * dedicated prediction transaction pool so waiting submissions cannot starve
 * the shared reader pool (auth profiles, M4 GETs, `/balls?since=...`); the
 * `FOR UPDATE` lock on `seq_counters` is the serialization point.
 */
export interface M4TxHandle extends M4PoolHandle {
  connect(): Promise<M4TxClient>;
}

export interface M4TxClient {
  query(
    text: string,
    values?: readonly (string | number | boolean | null | undefined)[],
  ): Promise<{ readonly rows: unknown[]; readonly rowCount?: number | null }>;
  release(destroy?: boolean): void;
}

/** Number of scheduled overs per innings (D01). */
export const SCHEDULED_OVERS = 5;
/** Ten wickets end an innings (D03). */
const MAX_WICKETS_INNINGS = 10;
/** Thirty legal balls end an innings (D01). */
const LEGAL_BALLS_INNINGS = 30;

/* ------------------------------------------------------------------ *
 * Pure scoring (D08)
 * ------------------------------------------------------------------ */

/** Bucket for an over's total team runs (extras included). */
export function bucketOf(actualRuns: number): Bucket {
  if (actualRuns <= 5) return '0-5';
  if (actualRuns <= 10) return '6-10';
  return '11+';
}

const BUCKET_INDEX: Readonly<Record<Bucket, number>> = { '0-5': 0, '6-10': 1, '11+': 2 };

/**
 * Points for a predicted bucket against the over's actual total team runs:
 * 10 for the exact bucket, 3 for a symmetrically adjacent bucket, else 0.
 */
export function pointsForBucket(predicted: Bucket, actualRuns: number): number {
  const actual = bucketOf(actualRuns);
  const distance = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]);
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

/* ------------------------------------------------------------------ *
 * Innings mapping
 * ------------------------------------------------------------------ */

function toApiInnings(cycleNum: number, localInnings: number): number {
  return 2 * (cycleNum - 1) + localInnings;
}

/** Decode a continuous API innings into its cycle and local innings. */
function fromApiInnings(apiInnings: number): { cycleNum: number; localInnings: 1 | 2 } {
  const cycleNum = Math.floor((apiInnings - 1) / 2) + 1;
  const localInnings = ((apiInnings - 1) % 2) + 1 as 1 | 2;
  return { cycleNum, localInnings };
}

/* ------------------------------------------------------------------ *
 * Row mapping
 * ------------------------------------------------------------------ */

/** A prediction as stored (LOCAL innings; `voided` not yet derived). */
interface StoredRecord {
  readonly innings: number;
  readonly over: number;
  readonly bucket: Bucket;
  readonly status: 'accepted' | 'locked' | 'settled';
  readonly pointsAwarded: number | null;
  readonly actualRuns: number | null;
}

function mapStoredRow(row: Record<string, unknown>): StoredRecord {
  const lockedAt = row.locked_at;
  const settledAt = row.settled_at;
  const actualRuns = row.actual_runs === null || row.actual_runs === undefined
    ? null
    : Number(row.actual_runs);
  const pointsAwarded = row.points_awarded === null || row.points_awarded === undefined
    ? null
    : Number(row.points_awarded);
  const status: StoredRecord['status'] =
    settledAt === null || settledAt === undefined
      ? lockedAt === null || lockedAt === undefined
        ? 'accepted'
        : 'locked'
      : 'settled';
  return {
    innings: Number(row.innings),
    over: Number(row.over_number),
    bucket: row.bucket as Bucket,
    status,
    pointsAwarded,
    actualRuns,
  };
}

/** Map a stored (local-innings) record to the API-facing record (continuous). */
function toApiRecord(stored: StoredRecord, cycleNum: number): PredictionRecord {
  return {
    innings: toApiInnings(cycleNum, stored.innings),
    over: stored.over,
    bucket: stored.bucket,
    status: stored.status,
    pointsAwarded: stored.pointsAwarded,
    actualRuns: stored.actualRuns,
  };
}

/* ------------------------------------------------------------------ *
 * Per-innings progress (committed history only — never an in-memory snapshot)
 * ------------------------------------------------------------------ */

interface InningsProgress {
  hasDeliveries: boolean;
  /** 0-based highest over index with at least one delivery (an over "started"
   *  the moment its first delivery committed, wide or no-ball included). */
  maxOverIndex: number;
  wickets: number;
  legalBalls: number;
}

/**
 * Reads, per innings of the cycle, the highest started over, wicket count and
 * legal-ball count from committed deliveries. Delivery-based, so the eligible
 * target and the void set are correct for a winning wide (0 legal balls still
 * starts over 1) and an exact six-ball closure (the following over is
 * unstarted) (CX-010).
 */
function parseInningsProgressRows(
  rows: readonly unknown[],
): { readonly one: InningsProgress; readonly two: InningsProgress } {
  const empty: InningsProgress = { hasDeliveries: false, maxOverIndex: 0, wickets: 0, legalBalls: 0 };
  const one: InningsProgress = { ...empty };
  const two: InningsProgress = { ...empty };
  for (const row of rows) {
    const r = row as Record<string, unknown>;
    const progress: InningsProgress = {
      hasDeliveries: true,
      maxOverIndex: Number(r.max_over),
      wickets: Number(r.wickets),
      legalBalls: Number(r.legal_balls),
    };
    if (Number(r.innings) === 2) {
      two.maxOverIndex = progress.maxOverIndex;
      two.wickets = progress.wickets;
      two.legalBalls = progress.legalBalls;
      two.hasDeliveries = true;
    } else {
      one.maxOverIndex = progress.maxOverIndex;
      one.wickets = progress.wickets;
      one.legalBalls = progress.legalBalls;
      one.hasDeliveries = true;
    }
  }
  return { one, two };
}

async function readInningsProgress(
  pool: M4PoolHandle,
  cycleId: string,
): Promise<{ readonly one: InningsProgress; readonly two: InningsProgress }> {
  const { rows } = await pool.query(
    `SELECT innings, max(over_index) AS max_over,
            count(*) FILTER (WHERE dismissal IS NOT NULL) AS wickets,
            count(*) FILTER (WHERE legal_ball) AS legal_balls
     FROM public.deliveries WHERE match_cycle_id = $1 GROUP BY innings`,
    [cycleId],
  );
  return parseInningsProgressRows(rows);
}

/** True when an innings has ended: ten wickets, thirty legal balls, or the
 *  next innings has begun. */
function inningsComplete(one: InningsProgress, two: InningsProgress): boolean {
  return two.hasDeliveries
    || one.wickets >= MAX_WICKETS_INNINGS
    || one.legalBalls >= LEGAL_BALLS_INNINGS;
}

/**
 * THE single eligible prediction target of a cycle: the next UNSTARTED over
 * (1-based). Predictions open at the start of the preceding over, so exactly
 * one target is eligible at a time; any later over is NOT eligible until the
 * earlier one has started. Both the POST eligibility check and the GET
 * eligibleTarget derive from this one calculation (CX-005: no second,
 * divergent target logic).
 */
function resolveEligibleTarget(
  progress: { readonly one: InningsProgress; readonly two: InningsProgress },
  hasResult: boolean,
): { localInnings: 1 | 2; over: number } | null {
  if (hasResult) return null;
  if (!progress.one.hasDeliveries) return { localInnings: 1, over: 1 };
  const i1Complete = inningsComplete(progress.one, progress.two);
  // Between innings: innings 1 just closed, innings 2 not started.
  if (i1Complete && !progress.two.hasDeliveries) return { localInnings: 2, over: 1 };
  const inSecond = progress.two.hasDeliveries;
  const active = inSecond ? progress.two : progress.one;
  const activeInnings: 1 | 2 = inSecond ? 2 : 1;
  const over = active.maxOverIndex + 2;
  if (over > SCHEDULED_OVERS) {
    // The active innings is at/beyond its final scheduled over. While the
    // first innings' final over is still in progress the target is the
    // second-innings opening window; otherwise there is no target.
    if (activeInnings === 1 && !i1Complete) return { localInnings: 2, over: 1 };
    return null;
  }
  return { localInnings: activeInnings, over };
}

/**
 * The never-started overs of the closed innings(es) of a cycle, derived from
 * committed deliveries (delivery-based, not the legal-ball count). A closed
 * innings is one whose next innings has begun (innings 1) or that carries the
 * match result (innings 2). Overs strictly after the highest started over of
 * that innings are void.
 */
function voidOversForClosedInnings(
  progress: { readonly one: InningsProgress; readonly two: InningsProgress },
  hasResult: boolean,
): ReadonlyMap<number, ReadonlySet<number>> {
  const voided = new Map<number, ReadonlySet<number>>();
  const i1Closed = inningsComplete(progress.one, progress.two);
  const i2Closed = hasResult;
  for (const inn of [1, 2]) {
    const p = inn === 1 ? progress.one : progress.two;
    const closed = inn === 1 ? i1Closed : i2Closed;
    if (!closed) continue;
    const startedCount = p.hasDeliveries ? p.maxOverIndex + 1 : 0;
    const set = new Set<number>();
    for (let o = startedCount + 1; o <= SCHEDULED_OVERS; o += 1) set.add(o);
    voided.set(inn, set);
  }
  return voided;
}

/**
 * ID of the most recent cycle of a match: the active one when it exists,
 * otherwise the last completed one (the match has rolled over).
 */
async function readLatestCycleId(
  pool: M4PoolHandle,
  matchId: string,
): Promise<string | null> {
  const { rows } = await pool.query(
    `SELECT c.id AS cycle_id
     FROM public.match_cycles c
     WHERE c.match_id = $1
     ORDER BY (c.ended_at IS NULL) DESC, c.cycle_num DESC
     LIMIT 1`,
    [matchId],
  );
  const row = rows[0] as Record<string, unknown> | undefined;
  return row === undefined ? null : String(row.cycle_id);
}

/* ------------------------------------------------------------------ *
 * Submission
 * ------------------------------------------------------------------ */

/**
 * P05: one immutable accepted prediction per fan per (cycle, innings, over).
 *
 * Transaction order (the concurrency guarantee):
 * 1. `SELECT ... FROM seq_counters ... FOR UPDATE` (blocking) — the
 *    serialization point. `commitBall` updates this same row first, so a
 *    submission cannot interleave with the lock/settle write of the target
 *    over: whoever holds the row lock commits first.
 * 2. Re-read the active cycle under the lock.
 * 3. Check the fan's EXISTING prediction for the target FIRST: identical
 *    bucket -> `existing` (idempotent, including after the window locks and
 *    after rollover); different
 *    bucket -> `conflict`/DUPLICATE_CONFLICT. Never silently retarget.
 * 4. Only if there is no existing row do we check eligibility (the single
 *    eligible target) and insert. A stale target or a closed window rejects
 *    with 422.
 */
export async function submitPrediction(
  pool: M4TxHandle,
  matchId: string,
  fanId: string,
  apiInnings: number,
  over: number,
  bucket: Bucket,
): Promise<SubmitOutcome> {
  // Structural validation: the API layer already rejects these, but the
  // store layer must not trust the caller (server-side authority, D06).
  if (!Number.isInteger(apiInnings) || apiInnings < 1) {
    return { kind: 'rejected', code: 'INVALID', message: `Invalid innings ${String(apiInnings)}` };
  }
  if (!Number.isInteger(over) || over < 1 || over > SCHEDULED_OVERS) {
    return { kind: 'rejected', code: 'INVALID', message: `Invalid over ${String(over)}` };
  }
  if (bucket !== '0-5' && bucket !== '6-10' && bucket !== '11+') {
    return { kind: 'rejected', code: 'INVALID', message: 'Invalid bucket' };
  }
  const requested = fromApiInnings(apiInnings);

  const client = await pool.connect();
  let released = false;
  const release = (destroy = false): void => {
    if (released) return;
    released = true;
    client.release(destroy);
  };
  try {
    await client.query('BEGIN');
    // Blocking lock on the counter row commitBall updates first.
    const counter = await client.query(
      `SELECT last_seq FROM public.seq_counters WHERE match_id = $1 FOR UPDATE`,
      [matchId],
    );

    if (counter.rowCount !== 1) throw new Error('Match counter unavailable');

    // Re-read the active cycle under the lock (it may have rolled over).
    const { rows: cycleRows } = await client.query(
      `SELECT c.id AS cycle_id, c.cycle_num, c.result
       FROM public.match_cycles c
       WHERE c.match_id = $1 AND c.ended_at IS NULL
       ORDER BY c.cycle_num DESC LIMIT 1`,
      [matchId],
    );
    const activeRow = cycleRows[0] as Record<string, unknown> | undefined;
    if (activeRow === undefined) {
      await client.query('ROLLBACK');
      release();
      return { kind: 'rejected', code: 'NOT_ELIGIBLE', message: 'No active match cycle; predictions are unavailable' };
    }
    const cycleNum = Number(activeRow.cycle_num);
    const cycleId = String(activeRow.cycle_id);
    const result = (activeRow.result ?? null) as Record<string, unknown> | null;

    if (requested.cycleNum > cycleNum) {
      await client.query('ROLLBACK');
      release();
      // Next-cycle pre-opening window: DEFERRED (uncovered window).
      return { kind: 'rejected', code: 'NOT_ELIGIBLE', message: 'Predictions for the next match cycle are not yet open' };
    }

    // Scope retries to the requested cycle even after rollover.
    const { rows: existingRows } = await client.query(
      `SELECT p.id, p.innings, p.over_number, p.bucket, p.locked_at, p.settled_at,
              p.actual_runs, p.points_awarded,
              c.id AS match_cycle_id, c.result AS cycle_result, c.ended_at AS cycle_ended_at
       FROM public.predictions p
       JOIN public.match_cycles c ON c.id = p.match_cycle_id
       WHERE p.fan_id = $1 AND p.innings = $3 AND p.over_number = $4 AND p.match_id = $5
         AND c.match_id = $5 AND c.cycle_num = $2`,
      [fanId, requested.cycleNum, requested.localInnings, over, matchId],
    );
    if (existingRows.length > 0) {
      const existingRow = existingRows[0] as Record<string, unknown>;
      const existing = mapStoredRow(existingRow);
      let apiRecord = toApiRecord(existing, requested.cycleNum);
      if (existing.status === 'accepted' && existingRow.match_cycle_id !== undefined) {
        const existingProgress = await readInningsProgress(
          client,
          String(existingRow.match_cycle_id),
        );
        const existingClosed =
          (existingRow.cycle_result !== null && existingRow.cycle_result !== undefined)
          || (existingRow.cycle_ended_at !== null && existingRow.cycle_ended_at !== undefined);
        const isVoid = voidOversForClosedInnings(existingProgress, existingClosed)
          .get(existing.innings)?.has(existing.over) === true;
        if (isVoid) {
          apiRecord = { ...apiRecord, status: 'voided', pointsAwarded: null, actualRuns: null };
        }
      }
      await client.query('ROLLBACK');
      release();
      if (existing.bucket === bucket) {
        return { kind: 'existing', prediction: apiRecord, message: 'Prediction already accepted' };
      }
      return { kind: 'conflict', code: 'DUPLICATE_CONFLICT', prediction: apiRecord, message: 'A different prediction was already accepted for this target' };
    }

    // No existing row: eligibility. A request for a previous or future cycle
    // is out of scope for the active cycle (never silently retargeted).
    if (requested.cycleNum < cycleNum) {
      await client.query('ROLLBACK');
      release();
      return { kind: 'rejected', code: 'STALE_TARGET', message: 'The target innings belongs to a previous match cycle' };
    }
    const progress = await readInningsProgress(client, cycleId);
    const target = resolveEligibleTarget(progress, result !== null);
    if (target === null || target.localInnings !== requested.localInnings || target.over !== over) {
      await client.query('ROLLBACK');
      release();
      return {
        kind: 'rejected',
        code: 'NOT_ELIGIBLE',
        message: result !== null
          ? 'The match has ended; no new predictions are eligible'
          : 'The target over is not open for prediction',
      };
    }

    // Insert; ON CONFLICT keeps a concurrent identical insert race-safe.
    const upsert = await client.query(
      `INSERT INTO public.predictions
         (fan_id, match_cycle_id, match_id, innings, over_number, bucket)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (fan_id, match_cycle_id, innings, over_number) DO NOTHING
       RETURNING id, innings, over_number, bucket, locked_at, settled_at,
                 actual_runs, points_awarded`,
      [fanId, cycleId, matchId, requested.localInnings, over, bucket],
    );
    if ((upsert.rowCount ?? 0) > 0) {
      const record = mapStoredRow(upsert.rows[0] as Record<string, unknown>);
      await client.query('COMMIT');
      release();
      return { kind: 'created', prediction: toApiRecord(record, cycleNum) };
    }
    // A concurrent insert won the race: re-read to decide existing/conflict.
    const { rows: racedRows } = await client.query(
      `SELECT id, innings, over_number, bucket, locked_at, settled_at,
              actual_runs, points_awarded
       FROM public.predictions
       WHERE fan_id = $1 AND match_cycle_id = $2 AND innings = $3
         AND over_number = $4 AND match_id = $5`,
      [fanId, cycleId, requested.localInnings, over, matchId],
    );
    const raced = racedRows[0] as Record<string, unknown> | undefined;
    if (raced === undefined) {
      await client.query('ROLLBACK');
      release();
      throw new Error('Prediction insert lost its conflict resolution');
    }
    await client.query('COMMIT');
    release();
    if (raced.bucket === bucket) {
      return { kind: 'existing', prediction: toApiRecord(mapStoredRow(raced), cycleNum), message: 'Prediction already accepted' };
    }
    return { kind: 'conflict', code: 'DUPLICATE_CONFLICT', prediction: toApiRecord(mapStoredRow(raced), cycleNum), message: 'A different prediction was already accepted for this target' };
  } catch (error) {
    let broken = false;
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    try {
      release(broken);
    } catch {
      // The client was already released; the original error still stands.
    }
    throw error;
  }
}

/* ------------------------------------------------------------------ *
 * Current state
 * ------------------------------------------------------------------ */

/**
 * P05/P06: the authoritative current-prediction state for a fan (or guest).
 *
 * - `eligibleTarget`: THE single eligible target of the current cycle, mapped
 *   to continuous API innings. `null` once the match has a result.
 * - `submissionsOpen`: true when that target over has not yet started.
 * - `myPrediction`: the fan's accepted pick for the eligible target.
 * - `lockedPrediction`: the fan's pick for the over in progress, until settlement.
 * - `settled`: the fan's settled records for the current cycle, plus any
 *   accepted prediction whose target over was voided (surfaced as "voided").
 *
 * Every API-facing record uses continuous innings (local -> continuous).
 */
export async function getCurrentPredictionState(
  pool: M4PoolHandle,
  matchId: string,
  fanId: string | null,
): Promise<CurrentPredictionState> {
  // Read cycle, delivery progress, and the fan's predictions in a single CTE
  // statement so PostgreSQL evaluates all three against one MVCC snapshot.
  const { rows: snapshotRows } = await pool.query(
    `WITH cycle AS (
       SELECT c.id AS cycle_id, c.cycle_num, c.result
       FROM public.match_cycles c
       WHERE c.match_id = $1
       ORDER BY (c.ended_at IS NULL) DESC, c.cycle_num DESC
       LIMIT 1
     ),
     progress AS (
       SELECT d.innings,
              max(d.over_index) AS max_over,
              count(*) FILTER (WHERE d.dismissal IS NOT NULL) AS wickets,
              count(*) FILTER (WHERE d.legal_ball) AS legal_balls
       FROM public.deliveries d
       JOIN cycle c ON c.cycle_id = d.match_cycle_id
       GROUP BY d.innings
     ),
     preds AS (
       SELECT p.innings, p.over_number, p.bucket, p.locked_at, p.settled_at,
              p.actual_runs, p.points_awarded
       FROM public.predictions p
       JOIN cycle c ON c.cycle_id = p.match_cycle_id
       WHERE $2::uuid IS NOT NULL AND p.fan_id = $2::uuid AND p.match_id = $1
       ORDER BY p.innings, p.over_number
     )
     SELECT c.cycle_id,
            c.cycle_num,
            c.result,
            COALESCE(
              (SELECT json_agg(row_to_json(progress) ORDER BY progress.innings) FROM progress),
              '[]'::json
            ) AS progress,
            COALESCE(
              (SELECT json_agg(row_to_json(preds) ORDER BY preds.innings, preds.over_number) FROM preds),
              '[]'::json
            ) AS predictions
     FROM cycle c`,
    [matchId, fanId],
  );
  const snapshot = snapshotRows[0] as Record<string, unknown> | undefined;
  if (snapshot === undefined) {
    return { eligibleTarget: null, submissionsOpen: false, myPrediction: null, lockedPrediction: null, settled: [] };
  }
  const cycleNum = Number(snapshot.cycle_num);
  const result = (snapshot.result ?? null) as Record<string, unknown> | null;
  const progressRows = Array.isArray(snapshot.progress) ? snapshot.progress : [];
  const progress = parseInningsProgressRows(progressRows);
  const target = resolveEligibleTarget(progress, result !== null);
  const eligibleTarget = target
    ? { innings: toApiInnings(cycleNum, target.localInnings), over: target.over }
    : null;
  const submissionsOpen = target !== null;

  if (fanId === null) {
    return { eligibleTarget, submissionsOpen, myPrediction: null, lockedPrediction: null, settled: [] };
  }

  const rows = Array.isArray(snapshot.predictions) ? snapshot.predictions : [];
  const voidedOvers = voidOversForClosedInnings(progress, result !== null);
  const surface = (stored: StoredRecord): PredictionRecord => {
    const isVoid = voidedOvers.get(stored.innings)?.has(stored.over) === true;
    const record = toApiRecord(stored, cycleNum);
    return isVoid
      ? { ...record, status: 'voided', pointsAwarded: null, actualRuns: null }
      : record;
  };
  const records = rows.map((row) => surface(mapStoredRow(row as Record<string, unknown>)));

  const lockedPrediction = records.find((rec) => rec.status === 'locked') ?? null;
  let myPrediction: PredictionRecord | null = null;
  if (target !== null) {
    const apiTarget = toApiInnings(cycleNum, target.localInnings);
    myPrediction =
      records.find((rec) => rec.innings === apiTarget && rec.over === target.over && rec.status === 'accepted')
      ?? null;
  }

  // settled: the fan's settled records plus voided (unsettled, never-started)
  // ones, all in continuous-innings form.
  const settled = records
    .filter((rec) => rec.status === 'settled' || rec.status === 'voided')
    .sort((a, b) => a.innings - b.innings || a.over - b.over);

  return { eligibleTarget, submissionsOpen, myPrediction, lockedPrediction, settled };
}

/* ------------------------------------------------------------------ *
 * Leaderboard
 * ------------------------------------------------------------------ */

/**
 * D10/P07: the CURRENT-CYCLE leaderboard.
 * - Points: SUM(points_awarded) over the fan's predictions in the current
 *   cycle; unsettled and voided predictions contribute 0 (COALESCE), no
 *   fabricated points.
 * - Inclusion: fans with an accepted-but-unsettled prediction appear at 0.
 * - Ordering: points DESC, then `users.name` ASC; shared ranks for equal
 *   points. Names come from `public.users.name` — never email, auth id, or
 *   another fan's bucket.
 */
export async function getLeaderboard(
  pool: M4PoolHandle,
  matchId: string,
): Promise<LeaderboardRow[]> {
  const cycleId = await readLatestCycleId(pool, matchId);
  if (cycleId === null) return [];

  // u.id is selected only as an internal, deterministic final tie-breaker
  // (after points DESC, name ASC); it is never included in the response
  // rows (privacy: no auth IDs, emails, or other fans' buckets).
  const { rows } = await pool.query(
    `SELECT u.id, u.name, COALESCE(SUM(p.points_awarded), 0) AS points
     FROM public.predictions p
     JOIN public.users u ON u.id = p.fan_id
     WHERE p.match_cycle_id = $1 AND p.match_id = $2
     GROUP BY u.id, u.name
     ORDER BY points DESC, u.name ASC, u.id ASC`,
    [cycleId, matchId],
  );

  const ranked: LeaderboardRow[] = [];
  let previousPoints: number | null = null;
  let previousRank = 0;
  for (const row of rows) {
    const r = row as Record<string, unknown>;
    const name = String(r.name ?? '');
    const points = Number(r.points ?? 0);
    const rank = previousPoints === points ? previousRank : ranked.length + 1;
    ranked.push({ rank, name, points });
    previousPoints = points;
    previousRank = rank;
  }
  return ranked;
}

/* ------------------------------------------------------------------ *
 * Settlement hooks (invoked inside PostgresStore.commitBall's transaction)
 * ------------------------------------------------------------------ */

export interface M4SettlementClient {
  query(
    text: string,
    values?: readonly (string | number | boolean | null | undefined)[],
  ): Promise<{ readonly rows: unknown[]; readonly rowCount?: number | null }>;
}

/**
 * First-delivery lock + simultaneous-close settlement of a target over's
 * predictions, run on `commitBall`'s writer client (inside that transaction).
 *
 * Two guarded writes:
 * 1. LOCK — every prediction of (innings, overNumber) not yet locked/settled
 *    gets `locked_at` stamped. Fires on the first ACTUAL delivery of the
 *    target over, including an opening wide/no-ball.
 * 2. SETTLE — when `actualRuns` is not null, the over closed in this very
 *    delivery: every unsettled prediction is settled with `pointsForBucket`
 *    points and `actual_runs` = the closure facts' total (extras included).
 *
 * The `settled_at IS NULL` guards make both writes idempotent (a repeated
 * commit cannot award points twice). A started over is scored even when
 * terminated early (early_closed). No network calls.
 */
export async function settlePredictionsForOver(
  client: M4SettlementClient,
  cycleId: string,
  localInnings: number,
  overNumber: number,
  actualRuns: number | null,
  isFirstDeliveryOfOver = true,
): Promise<void> {
  if (actualRuns === null) {
    if (!isFirstDeliveryOfOver) return;
    await client.query(
      `UPDATE public.predictions
       SET locked_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE match_cycle_id = $1 AND innings = $2 AND over_number = $3
         AND locked_at IS NULL AND settled_at IS NULL`,
      [cycleId, localInnings, overNumber],
    );
    return;
  }

  // Compute all three bucket payouts through `pointsForBucket` (single source of
  // truth while D08 remains open) and settle in one set-based UPDATE.
  const points0To5 = pointsForBucket('0-5', actualRuns);
  const points6To10 = pointsForBucket('6-10', actualRuns);
  const points11Plus = pointsForBucket('11+', actualRuns);
  await client.query(
    `UPDATE public.predictions
     SET locked_at = COALESCE(locked_at, clock_timestamp()),
         settled_at = clock_timestamp(),
         updated_at = clock_timestamp(),
         actual_runs = $4,
         points_awarded = CASE bucket
           WHEN '0-5' THEN $5::integer
           WHEN '6-10' THEN $6::integer
           WHEN '11+' THEN $7::integer
         END
     WHERE match_cycle_id = $1 AND innings = $2 AND over_number = $3
       AND settled_at IS NULL`,
    [cycleId, localInnings, overNumber, actualRuns, points0To5, points6To10, points11Plus],
  );
}

/**
 * Never-started overs of a closed innings are void: they are left UNSETTLED
 * in the database (the schema cannot store a settled-without-runs row) and
 * award no points; `getCurrentPredictionState` and `submitPrediction` surface
 * them as "voided". Deliberately performs no writes.
 * `maxStartedOverIndex0Based` is the innings' highest started over (0-based;
 * -1 when none).
 */
export async function voidUnreachedOversOfClosedInnings(
  client: M4SettlementClient,
  cycleId: string,
  localInnings: number,
  maxStartedOverIndex0Based: number,
): Promise<void> {
  void client;
  void cycleId;
  void localInnings;
  void maxStartedOverIndex0Based;
}
