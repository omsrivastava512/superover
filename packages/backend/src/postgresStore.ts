import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Pool, type PoolClient } from 'pg';
import { postgresProfiles } from './auth/profiles.js';
import { replayCycle, verifyGlobalSeqMonotonic } from './domain.js';
import type { CreditedDelivery, MatchConfig, MatchResult, TransitionFacts } from './domain.js';
import { formatBallFrame } from './format.js';
import {
  settlePredictionsForOver,
  voidUnreachedOversOfClosedInnings,
  type M4PoolHandle,
  type M4TxHandle,
} from './predictions.js';
import { WriterConflict, type MatchCycleRecord, type PersistedBall, type Store } from './types.js';

interface DeliveryRow {
  seq: string;
  match_id: string;
  cycle_num: number;
  innings: 1 | 2;
  over_index: number;
  striker_id: string;
  bowler_id: string;
  delivery_type: CreditedDelivery['deliveryType'];
  legal_ball: boolean;
  team_runs_delta: number;
  batter_runs_delta: number;
  extras_delta: number;
  qualifier: CreditedDelivery['qualifier'];
  dismissal: NonNullable<CreditedDelivery['dismissal']> | null;
  is_chase_ended: boolean;
  is_first_ball_of_over: boolean;
  created_at: Date;
}

function fromRow(row: DeliveryRow): PersistedBall {
  const seq = Number(row.seq);
  if (!Number.isSafeInteger(seq) || seq < 1) throw new Error('Invalid delivery sequence');
  const credit: CreditedDelivery = {
    seq,
    matchId: row.match_id,
    inningsNumber: row.innings,
    overIndex: row.over_index,
    striker: row.striker_id,
    bowler: row.bowler_id,
    deliveryType: row.delivery_type,
    legalBall: row.legal_ball,
    teamDelta: row.team_runs_delta,
    batterDelta: row.batter_runs_delta,
    extrasDelta: row.extras_delta,
    qualifier: row.qualifier,
    ...(row.dismissal === null ? {} : { dismissal: row.dismissal }),
    ...(row.is_chase_ended ? { isChaseEnded: true } : {}),
  };
  return {
    seq,
    matchCycle: row.cycle_num,
    credit,
    frame: formatBallFrame(seq, credit, row.is_first_ball_of_over),
    committedAtMs: row.created_at.getTime(),
  };
}

const deliveryQuery = `
  SELECT d.*, c.cycle_num FROM public.deliveries d
  JOIN public.match_cycles c ON c.id = d.match_cycle_id
  WHERE d.match_id = $1`;

interface HeadRow {
  last_seq: string;
  delivery_seq: string | null;
  cycle_id: string | null;
  cycle_num: number;
  config: MatchConfig;
  result: MatchResult | null;
  is_v2: boolean;
}

/** Only the current cycle is cached. Historical reads use the (match_id, seq) index. */
export class PostgresStore implements Store {
  private readonly holder = randomUUID();
  private watermark = 0;
  private cycle: MatchCycleRecord | null = null;
  private cycleId: string | null = null;
  private balls: PersistedBall[] = [];
  private available = true;
  private ownsLease = false;

  private constructor(
    private readonly matchId: string,
    private readonly writer: Pool,
    private readonly readers: Pool,
    private readonly predictionTx: Pool,
  ) {}

  static async open(matchId: string, connectionString: string, ca?: string): Promise<PostgresStore> {
    const url = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || !url.password) {
      throw new Error('Use a PostgreSQL connection URL with a password and no query parameters');
    }
    const options = {
      connectionString,
      ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,
      query_timeout: 8000,
    };
    const writer = new Pool({ ...options, max: 1, idleTimeoutMillis: 0 });
    const readers = new Pool({ ...options, max: 3 });
    // Dedicated single-connection pool for prediction submission transactions so
    // waiting on `seq_counters FOR UPDATE` cannot starve `readers` (auth, M4 GETs,
    // and `/balls?since=...`). Inherits verified TLS + CA and timeouts.
    const predictionTx = new Pool({ ...options, max: 1, idleTimeoutMillis: 0 });
    for (const pool of [writer, readers, predictionTx]) {
      pool.on('error', () => console.error('Idle PostgreSQL connection lost'));
    }
    const store = new PostgresStore(matchId, writer, readers, predictionTx);
    try {
      await store.restore();
      return store;
    } catch (error) {
      await Promise.all([writer.end(), readers.end(), predictionTx.end()]);
      throw error;
    }
  }

  get profiles() {
    return postgresProfiles(this.readers);
  }

  get m4ReadPool(): M4PoolHandle {
    return this.readers;
  }

  get m4TxPool(): M4TxHandle {
    return this.predictionTx;
  }

  private async restore(): Promise<void> {
    const { rows: [head] } = await this.writer.query<HeadRow>(`
      SELECT s.last_seq, (SELECT max(seq) FROM public.deliveries WHERE match_id = s.match_id) AS delivery_seq,
             c.id AS cycle_id, c.cycle_num, c.config, c.result,
             to_regclass('public.match_state_snapshots') IS NULL AS is_v2
      FROM public.seq_counters s
      JOIN public.simulator_leases l ON l.match_id = s.match_id
      LEFT JOIN public.match_cycles c ON c.match_id = s.match_id AND c.ended_at IS NULL
      WHERE s.match_id = $1`, [this.matchId]);
    if (!head?.is_v2) throw new Error('The live feed requires the V2 database schema');
    if (!head || !Number.isSafeInteger(Number(head.last_seq)) ||
        Number(head.last_seq) !== Number(head.delivery_seq)) {
      throw new Error('Database counter and delivery history disagree');
    }
    this.watermark = Number(head.last_seq);
    if (this.watermark === 0 && head.cycle_id === null) return;
    if (!head.cycle_id || head.config.matchId !== this.matchId) throw new Error('Missing active match');
    this.cycleId = head.cycle_id;
    const { rows } = await this.writer.query<DeliveryRow>(
      `${deliveryQuery} AND d.match_cycle_id = $2 AND d.seq <= $3 ORDER BY d.seq`,
      [this.matchId, this.cycleId, this.watermark],
    );
    this.balls = rows.map(fromRow);
    const first = this.balls[0];
    if (!first || this.balls.at(-1)?.seq !== this.watermark || !verifyGlobalSeqMonotonic(this.balls, first.seq).ok) {
      throw new Error('Missing active cycle deliveries');
    }
    if (head.cycle_num === 1) {
      if (first.seq !== 1) throw new Error('Missing initial delivery');
    } else {
      const { rows: [previous] } = await this.writer.query<{ cycle_num: number }>(
        `${deliveryQuery} AND d.seq = $2 AND c.ended_at IS NOT NULL`, [this.matchId, first.seq - 1],
      );
      if (previous?.cycle_num !== head.cycle_num - 1) throw new Error('Missing previous match boundary');
    }
    const restored = replayCycle({ config: head.config }, this.balls);
    if (!restored.ok || !isDeepStrictEqual(restored.state.result ?? null, head.result)) {
      throw new Error('Committed history failed replay verification');
    }
    // Replay uses a per-cycle sequence. The live scorer keeps the last credit without it.
    const state = restored.state;
    if (state.lastDelivery) delete state.lastDelivery.seq;
    this.cycle = {
      matchCycle: head.cycle_num,
      config: head.config,
      state,
      completed: state.result !== undefined,
    };
  }

  getWatermark(): number {
    return this.watermark;
  }

  // Render can route requests to a replacement while the previous process is
  // still writing. Follow the committed head until that writer releases its lease.
  async syncWriter(intervalMs: number): Promise<boolean> {
    if (this.ownsLease) return true;
    const { rows: [head] } = await this.writer.query<{ last_seq: string; ready: boolean }>(`
      SELECT s.last_seq, l.expires_at <= clock_timestamp()
        AND (s.last_seq = 0 OR s.updated_at + $2::integer * interval '1 millisecond' <= clock_timestamp()) AS ready
      FROM public.seq_counters s JOIN public.simulator_leases l USING (match_id)
      WHERE s.match_id = $1`, [this.matchId, intervalMs]);
    if (!head || Number(head.last_seq) < this.watermark) throw new Error('Invalid database watermark');
    if (Number(head.last_seq) > this.watermark) await this.restore();
    return head.ready;
  }

  getActiveCycle(matchId: string): MatchCycleRecord | null {
    return matchId === this.matchId ? this.cycle : null;
  }

  saveCycle(cycle: MatchCycleRecord): void {
    // The first toss becomes durable in the same transaction as its first ball.
    if (this.watermark !== 0 || this.cycle !== null || cycle.config.matchId !== this.matchId) {
      throw new Error('Unexpected cycle initialization');
    }
    this.cycle = cycle;
  }

  async getBallsSince(matchId: string, since: number, limit?: number): Promise<readonly PersistedBall[]> {
    if (matchId !== this.matchId || since >= this.watermark) return [];
    if (since >= this.balls[0]!.seq - 1) {
      return this.balls.filter((entry) => entry.seq > since).slice(0, limit);
    }
    const { rows } = await this.readers.query<DeliveryRow>(
      `${deliveryQuery} AND d.seq > $2 AND d.seq <= $3 ORDER BY d.seq LIMIT $4`,
      [matchId, since, this.watermark, limit ?? null],
    );
    return rows.map(fromRow);
  }

  getAllBalls(matchId: string): Promise<readonly PersistedBall[]> {
    return this.getBallsSince(matchId, 0);
  }

  getBallsForCycle(matchId: string, matchCycle: number): readonly PersistedBall[] {
    if (matchId !== this.matchId || matchCycle !== this.cycle?.matchCycle) {
      throw new Error('Only the current cycle is available for synchronous replay');
    }
    return this.balls.slice();
  }

  getLastWindow(matchId: string): readonly PersistedBall[] {
    return matchId === this.matchId ? this.balls.slice(-20) : [];
  }

  private async writeCycle(client: PoolClient, cycle: MatchCycleRecord): Promise<string> {
    if (this.cycleId && this.cycle?.matchCycle === cycle.matchCycle) return this.cycleId;
    if (this.cycleId) {
      const previous = this.cycle!;
      if (!previous.completed || cycle.matchCycle !== previous.matchCycle + 1) {
        throw new Error('Invalid match rollover');
      }
      const closed = await client.query(`
        UPDATE public.match_cycles SET ended_at = clock_timestamp()
        WHERE id = $1 AND ended_at IS NULL AND result IS NOT NULL`, [this.cycleId]);
      if (closed.rowCount !== 1) throw new Error('Match rollover conflict');
    }
    const { rows } = await client.query<{ id: string }>(`
      INSERT INTO public.match_cycles (match_id, cycle_num, config)
      VALUES ($1, $2, $3) RETURNING id`, [this.matchId, cycle.matchCycle, cycle.config]);
    return rows[0]!.id;
  }

  private async writeBall(
    client: PoolClient, cycleId: string, entry: PersistedBall, cycle: MatchCycleRecord, facts: TransitionFacts,
  ): Promise<void> {
    const credit = entry.credit;
    const innings = cycle.state.innings;
    const ballInOver = (innings.legalBalls - Number(credit.legalBall)) % 6;
    await client.query(`
      INSERT INTO public.deliveries (
        match_id, seq, match_cycle_id, innings, over_index, ball_in_over, delivery_type,
        team_runs_delta, batter_runs_delta, extras_delta, legal_ball, qualifier, dismissal,
        striker_id, bowler_id, is_chase_ended, is_first_ball_of_over, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,clock_timestamp())`, [
      this.matchId, entry.seq, cycleId, credit.inningsNumber, credit.overIndex, ballInOver,
      credit.deliveryType, credit.teamDelta, credit.batterDelta, credit.extrasDelta,
      credit.legalBall, credit.qualifier, credit.dismissal ?? null, credit.striker, credit.bowler,
      credit.isChaseEnded ?? false, entry.frame.overLabel !== undefined,
    ]);
    if (facts.over) {
      const over = this.balls.filter((ball) => ball.matchCycle === cycle.matchCycle &&
        ball.credit.inningsNumber === credit.inningsNumber && ball.credit.overIndex === credit.overIndex);
      const deliveries = [...over, entry];
      const wickets = deliveries.filter((ball) => ball.credit.dismissal !== undefined).length;
      const extras = deliveries.reduce((sum, ball) => sum + ball.credit.extrasDelta, 0);
      await client.query(`
        INSERT INTO public.over_summaries
          (match_cycle_id, match_id, innings, over_number, kind, runs, legal_balls, wickets, extras)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
        cycleId, this.matchId, credit.inningsNumber, credit.overIndex + 1, facts.over.kind,
        facts.over.actualRuns, facts.over.legalBalls, wickets, extras,
      ]);
    }
    if (facts.match) {
      const result = await client.query(`
        UPDATE public.match_cycles SET result = $2
        WHERE id = $1 AND ended_at IS NULL AND result IS NULL`, [cycleId, facts.match.result]);
      if (result.rowCount !== 1) throw new Error('Match result conflict');
    }
    // M4: settle this over's predictions in the same transaction, so a lost
    // COMMIT can never be replayed into a second, divergent settlement.
    // A closing delivery settles (scoring the actual runs, extras included)
    // even when the innings ended early; an opening delivery locks only.
    const actualRuns = facts.over?.actualRuns ?? null;
    await settlePredictionsForOver(
      client, cycleId, credit.inningsNumber, credit.overIndex + 1, actualRuns,
      entry.frame.overLabel !== undefined,
    );
    // Unstarted overs of a closed innings are derived as "voided" on read
    // (no voided column in schema); this hook is a deliberate no-op boundary.
    if (facts.innings || facts.match) {
      await voidUnreachedOversOfClosedInnings(
        client, cycleId, credit.inningsNumber, credit.overIndex,
      );
    }
  }

  async commitBall(entry: PersistedBall, cycle: MatchCycleRecord, facts: TransitionFacts): Promise<void> {
    if (!this.available || entry.seq !== this.watermark + 1 || entry.credit.matchId !== this.matchId) {
      throw new Error('Invalid delivery or unavailable store');
    }
    let client: PoolClient | undefined;
    let committing = false;
    let cycleId: string;
    try {
      client = await this.writer.connect();
      await client.query('BEGIN');
      // The guarded update locks the counter first. A stale writer cannot advance it.
      const counter = await client.query(`
        UPDATE public.seq_counters SET last_seq = last_seq + 1, updated_at = clock_timestamp()
        WHERE match_id = $1 AND last_seq = $2`, [this.matchId, this.watermark]);
      if (counter.rowCount !== 1) throw new WriterConflict('Stale simulator sequence');
      const lease = await client.query(`
        UPDATE public.simulator_leases SET holder_id = $2, expires_at = clock_timestamp() + interval '3 seconds'
        WHERE match_id = $1 AND (holder_id = $2 OR expires_at <= clock_timestamp())`, [this.matchId, this.holder]);
      if (lease.rowCount !== 1) throw new WriterConflict('Another simulator owns this match');
      cycleId = await this.writeCycle(client, cycle);
      await this.writeBall(client, cycleId, entry, cycle, facts);
      committing = true;
      await client.query('COMMIT');
      client.release();
    } catch (error) {
      if (client) {
        if (!committing) await client.query('ROLLBACK').catch(() => undefined);
        client.release(true);
      }
      if (error instanceof WriterConflict) {
        this.ownsLease = false;
        throw error;
      }
      this.available = false;
      if (!committing) throw error;
      // A lost COMMIT response must never cause a second draw for the same sequence.
      await this.restore();
      if (this.watermark !== entry.seq || !isDeepStrictEqual(this.cycle, cycle) ||
          !isDeepStrictEqual(this.balls.at(-1)?.credit, entry.credit)) {
        throw new Error('Unable to confirm delivery after connection loss');
      }
      this.available = true;
      this.ownsLease = true;
      return;
    }
    this.ownsLease = true;
    if (this.cycleId !== cycleId) this.balls = [];
    this.cycleId = cycleId;
    this.cycle = cycle;
    this.balls.push(entry);
    this.watermark = entry.seq;
  }

  isAvailable(): boolean {
    return this.available;
  }

  isWriter(): boolean {
    return this.ownsLease;
  }

  async close(): Promise<void> {
    this.available = false;
    try {
      await this.writer.query(`
        UPDATE public.simulator_leases SET expires_at = clock_timestamp()
        WHERE match_id = $1 AND holder_id = $2`, [this.matchId, this.holder]);
    } finally {
      await Promise.all([this.writer.end(), this.readers.end(), this.predictionTx.end()]);
    }
  }
}
