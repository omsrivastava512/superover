/**
 * M4 (Predictions & Leaderboard) HTTP client for the live surface.
 *
 * Wraps the three backend endpoints from the M4 API contract:
 * - `POST /api/matches/:id/predictions`
 * - `GET  /api/matches/:id/predictions/current`
 * - `GET  /api/matches/:id/leaderboard`
 *
 * Uses browser/native `fetch` (no new dependencies). Errors surface as
 * typed classes so the UI layer can map them onto states without
 * reinterpreting HTTP semantics.
 */

export type M4Bucket = '0-5' | '6-10' | '11+';

export type M4PredictionStatus = 'accepted' | 'locked' | 'settled' | 'voided';

export interface M4PredictionRecord {
  readonly innings: number;
  readonly over: number;
  readonly bucket: M4Bucket;
  readonly status: M4PredictionStatus;
  readonly pointsAwarded: number | null;
  readonly actualRuns: number | null;
}

export interface M4EligibleTarget {
  readonly innings: number;
  readonly over: number;
}

export interface M4CurrentPredictionState {
  readonly eligibleTarget: M4EligibleTarget | null;
  readonly submissionsOpen: boolean;
  readonly myPrediction: M4PredictionRecord | null;
  readonly lockedPrediction: M4PredictionRecord | null;
  readonly settled: readonly M4PredictionRecord[];
}

export interface M4LeaderboardEntry {
  readonly rank: number;
  readonly name: string;
  readonly points: number;
}

/** Thrown for 503 `M4_UNAVAILABLE` responses (local JSON feed, no Postgres). */
export class M4UnavailableError extends Error {
  readonly code = 'M4_UNAVAILABLE';
  constructor(message: string, readonly retryable = false) {
    super(message);
    this.name = 'M4UnavailableError';
  }
}

/** Thrown for 401 responses; the UI should route through the logout flow. */
export class M4AuthError extends Error {
  readonly code = 'M4_UNAUTHORIZED';
  constructor() {
    super('Authentication expired.');
    this.name = 'M4AuthError';
  }
}

/** Thrown for 409/422 submission rejections; carries the server's message. */
export class M4RejectionError extends Error {
  readonly kind: 'conflict' | 'invalid';
  constructor(kind: 'conflict' | 'invalid', message: string) {
    super(message);
    this.name = 'M4RejectionError';
    this.kind = kind;
  }
}

/** Thrown for other transport / unexpected-response failures. */
export class M4RequestError extends Error {
  readonly code = 'M4_REQUEST_FAILED';
  constructor(message: string) {
    super(message);
    this.name = 'M4RequestError';
  }
}

function isBucket(value: unknown): value is M4Bucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parsePredictionRecord(raw: unknown): M4PredictionRecord | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    typeof raw.innings !== 'number' ||
    typeof raw.over !== 'number' ||
    !isBucket(raw.bucket)
  ) {
    return null;
  }
  const status: M4PredictionStatus | null =
    raw.status === 'accepted' ||
    raw.status === 'locked' ||
    raw.status === 'settled' ||
    raw.status === 'voided'
      ? raw.status
      : null;
  if (status === null) {
    return null;
  }
  return {
    innings: raw.innings,
    over: raw.over,
    bucket: raw.bucket,
    status,
    pointsAwarded: typeof raw.pointsAwarded === 'number' ? raw.pointsAwarded : null,
    actualRuns: typeof raw.actualRuns === 'number' ? raw.actualRuns : null,
  };
}

function parseCurrentState(raw: unknown): M4CurrentPredictionState | null {
  if (!isRecord(raw)) {
    return null;
  }
  let eligibleTarget: M4EligibleTarget | null = null;
  if (raw.eligibleTarget !== null) {
    if (!isRecord(raw.eligibleTarget)) {
      return null;
    }
    if (
      typeof raw.eligibleTarget.innings !== 'number' ||
      typeof raw.eligibleTarget.over !== 'number'
    ) {
      return null;
    }
    eligibleTarget = {
      innings: raw.eligibleTarget.innings,
      over: raw.eligibleTarget.over,
    };
  }
  if (typeof raw.submissionsOpen !== 'boolean') {
    return null;
  }
  const settledRaw: unknown = raw.settled;
  const settled: M4PredictionRecord[] = Array.isArray(settledRaw)
    ? settledRaw
        .map(parsePredictionRecord)
        .filter((entry): entry is M4PredictionRecord => entry !== null)
    : [];
  return {
    eligibleTarget,
    submissionsOpen: raw.submissionsOpen,
    myPrediction: parsePredictionRecord(raw.myPrediction),
    lockedPrediction: parsePredictionRecord(raw.lockedPrediction),
    settled,
  };
}

function parseLeaderboard(raw: unknown): M4LeaderboardEntry[] | null {
  if (!isRecord(raw) || !Array.isArray(raw.leaderboard)) {
    return null;
  }
  const rows: M4LeaderboardEntry[] = [];
  for (const item of raw.leaderboard) {
    if (
      !isRecord(item) ||
      typeof item.rank !== 'number' ||
      typeof item.name !== 'string' ||
      typeof item.points !== 'number'
    ) {
      return null;
    }
    rows.push({ rank: item.rank, name: item.name, points: item.points });
  }
  return rows;
}

async function readErrorBody(response: Response): Promise<{ message: string; code?: unknown }> {
  try {
    const body: unknown = await response.clone().json();
    if (isRecord(body)) {
      if (typeof body.message === 'string' && body.message.trim().length > 0) {
        return { message: body.message, code: body.code };
      }
      if (typeof body.error === 'string' && body.error.trim().length > 0) {
        return { message: body.error, code: body.code };
      }
    }
  } catch {
    // No JSON body or unreadable; fall through to the generic message.
  }
  return { message: `Request failed (${response.status}).` };
}

async function readErrorText(response: Response): Promise<string> {
  return (await readErrorBody(response)).message;
}

async function predictionUnavailable(response: Response): Promise<M4UnavailableError> {
  const { message, code } = await readErrorBody(response);
  return new M4UnavailableError(message, code !== 'M4_UNAVAILABLE');
}

export interface M4RequestOptions {
  readonly apiBaseUrl: string;
  readonly matchId: string;
  /** When absent the request is sent without a bearer header (guest). */
  readonly token?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

function buildHeaders(options: M4RequestOptions, jsonBody?: string): HeadersInit {
  const headers: Record<string, string> = {};
  if (jsonBody !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token !== undefined && options.token.trim().length > 0) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  return headers;
}

function baseUrl(options: M4RequestOptions): string {
  const trimmed = options.apiBaseUrl.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : 'http://localhost:5198';
}

function matchPath(options: M4RequestOptions): string {
  return `/api/matches/${encodeURIComponent(options.matchId)}`;
}

/**
 * POST /api/matches/:id/predictions, body exactly { innings, over, bucket }.
 *
 * - 201/200 -> returns the accepted record (identical retry is not an error).
 * - 409     -> M4RejectionError('conflict') with the server's message.
 * - 422     -> M4RejectionError('invalid') with the server's message.
 * - 401     -> M4AuthError (caller routes through the logout flow).
 * - 503     -> M4UnavailableError with the server's message.
 */
export async function submitLivePrediction(
  options: M4RequestOptions,
  target: M4EligibleTarget,
  bucket: M4Bucket,
): Promise<M4PredictionRecord> {
  const fetchFn = options.fetchImpl ?? fetch;
  const response = await fetchFn(
    `${baseUrl(options)}${matchPath(options)}/predictions`,
    {
      method: 'POST',
      headers: buildHeaders(options, JSON.stringify({
        innings: target.innings,
        over: target.over,
        bucket,
      })),
      body: JSON.stringify({
        innings: target.innings,
        over: target.over,
        bucket,
      }),
    },
  );

  if (response.status === 401) {
    throw new M4AuthError();
  }
  if (response.status === 503) {
    throw await predictionUnavailable(response);
  }
  if (response.status === 409 || response.status === 422) {
    throw new M4RejectionError(
      response.status === 409 ? 'conflict' : 'invalid',
      await readErrorText(response),
    );
  }
  if (response.status !== 200 && response.status !== 201) {
    throw new M4RequestError(await readErrorText(response));
  }
  const body: unknown = await response.json();
  const record = isRecord(body) ? parsePredictionRecord(body.prediction) : null;
  if (record === null) {
    throw new M4RequestError('Unexpected predictions response payload.');
  }
  return record;
}

/**
 * GET /api/matches/:id/predictions/current (guests allowed).
 * Throws M4UnavailableError on 503; M4RequestError on other failures.
 */
export async function fetchLiveCurrentPrediction(
  options: M4RequestOptions,
): Promise<M4CurrentPredictionState> {
  const fetchFn = options.fetchImpl ?? fetch;
  const response = await fetchFn(
    `${baseUrl(options)}${matchPath(options)}/predictions/current`,
    { headers: buildHeaders(options) },
  );
  if (response.status === 401) {
    throw new M4AuthError();
  }
  if (response.status === 503) {
    throw await predictionUnavailable(response);
  }
  if (!response.ok) {
    throw new M4RequestError(await readErrorText(response));
  }
  const body: unknown = await response.json();
  const parsed = parseCurrentState(body);
  if (parsed === null) {
    throw new M4RequestError('Unexpected predictions/current response payload.');
  }
  return parsed;
}

/**
 * GET /api/matches/:id/leaderboard (guests allowed) -> { leaderboard: [...] }.
 * Throws M4UnavailableError on 503; M4RequestError on other failures.
 */
export async function fetchLiveLeaderboard(
  options: M4RequestOptions,
): Promise<M4LeaderboardEntry[]> {
  const fetchFn = options.fetchImpl ?? fetch;
  // Leaderboard is public and identical for guests and signed-in fans; omit
  // Authorization so an expired token cannot fail standings or force logout.
  const response = await fetchFn(
    `${baseUrl(options)}${matchPath(options)}/leaderboard`,
  );
  if (response.status === 503) {
    throw new M4UnavailableError(await readErrorText(response));
  }
  if (!response.ok) {
    throw new M4RequestError(await readErrorText(response));
  }
  const body: unknown = await response.json();
  const parsed = parseLeaderboard(body);
  if (parsed === null) {
    throw new M4RequestError('Unexpected leaderboard response payload.');
  }
  return parsed;
}
