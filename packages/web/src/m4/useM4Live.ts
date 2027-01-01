/**
 * `useM4Live`: live (non-demo) predictions & leaderboard state for the
 * match centre.
 *
 * Refresh triggers (never per ball, no extra heartbeat, no independent
 * replay cursor; every fetch piggybacks on the existing ball-event
 * boundaries and the existing connection controller):
 * - initial load: when the match snapshot becomes available,
 * - committed delivery boundaries that can start/lock/settle a prediction
 *   target (over start/end, innings end, chase end) via `m4BoundaryKey`,
 * - a successful submission,
 * - a 409/422 rejection (reload the authoritative target),
 * - socket reconnect (existing connection-status transition).
 *
 * Stale-response protection: every request is tagged with the boundary key
 * (rejections additionally with the target innings+over key); a response
 * that resolves after the boundary advanced (over moved on, reconnect reset
 * state) or after a newer refresh superseded it is ignored.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchLiveCurrentPrediction,
  fetchLiveLeaderboard,
  submitLivePrediction,
  M4AuthError,
  M4RejectionError,
  M4UnavailableError,
  type M4Bucket,
  type M4CurrentPredictionState,
  type M4EligibleTarget,
  type M4LeaderboardEntry,
  type M4PredictionRecord,
} from './m4-api';

export type M4FetchStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'error'
  | 'unavailable';

export interface M4Rejection {
  readonly kind: 'conflict' | 'invalid';
  readonly message: string;
  /** `innings:over` key the rejection belongs to; ignored once it advances. */
  readonly targetKey: string;
}

export interface M4LiveData {
  /** Predictions panel: `idle` until the match snapshot is available. */
  readonly predictionsStatus: M4FetchStatus;
  readonly predictionsMessage: string | null;
  readonly current: M4CurrentPredictionState | null;
  /** Locally confirmed pick after a successful submission (until refresh). */
  readonly confirmedPick: M4PredictionRecord | null;
  readonly submitting: boolean;
  readonly rejection: M4Rejection | null;
  /** Leaderboard (standings list). */
  readonly leaderboardStatus: M4FetchStatus;
  readonly leaderboardMessage: string | null;
  readonly leaderboard: readonly M4LeaderboardEntry[] | null;
  /**
   * Submit a pick for the given target. Duplicate calls while a request is
   * in flight are ignored. 401 routes through `onAuthExpired`; a stale
   * response (boundary moved / reconnect reset state) is ignored.
   */
  readonly submit: (target: M4EligibleTarget, bucket: M4Bucket) => Promise<void>;
  /**
   * Reload the authoritative prediction + leaderboard state for the current
   * boundary. Used after a 409/422 rejection.
   */
  readonly refresh: () => void;
}

export interface M4LiveOptions {
  readonly apiBaseUrl: string;
  readonly matchId: string;
  /** Bearer token from the real AuthView session; undefined for guests. */
  readonly token?: string | undefined;
  /** True once the live match snapshot has loaded. */
  readonly hasSnapshot: boolean;
  /** `m4BoundaryKey` of the current live scoreboard state. */
  readonly boundaryKey: string;
  /** Existing connection controller's status (reconnect trigger). */
  readonly connectionStatus: string;
  /** Existing expiry/logout flow: drops the UI back to guest state. */
  readonly onAuthExpired: () => void;
  readonly fetchImpl?: typeof fetch | undefined;
}

/**
 * A key that changes exactly when a committed boundary can change prediction
 * state, and on NO ordinary legal ball inside an over:
 * - `startedOvers` (delivery-based): the count of overs that have received an
 *   actual first delivery (overLabel), so an opening wide/no-ball advances it
 *   while the six legal balls of a completed over do not. Refreshing here is
 *   what locks/settles the prior over and opens the next.
 * - `completedOvers`: an over (or the whole innings) closes on its 6th legal
 *   ball, so count finished overs as floor(legalBalls / 6). This is a no-op
 *   for balls 1-5 of an over, which is what keeps ordinary deliveries from
 *   triggering a refresh; it fires exactly at over/innings settlement.
 * - `terminal`: the innings ends by all-out (wickets >= 10) or the chase
 *   completes (runs >= target) - both are closures that settle/void picks.
 * - `innings`: rollover.
 *
 * Reconnect is a separate trigger (a refresh-generation bump), not part of
 * this key.
 */
export function m4BoundaryKey(state: {
  readonly innings: number | null;
  readonly runs: number;
  readonly wickets: number;
  readonly legalBalls: number;
  readonly startedOvers: number;
  readonly target?: number | undefined;
}): string {
  const clampedLegal = Number.isFinite(state.legalBalls)
    ? Math.max(0, state.legalBalls)
    : 0;
  const completedOvers = Math.floor(clampedLegal / 6);
  const terminal =
    state.wickets >= 10 ||
    (state.target !== undefined &&
      Number.isFinite(state.runs) &&
      state.runs >= state.target)
      ? 1
      : 0;
  return [
    state.innings ?? 0,
    state.startedOvers,
    completedOvers,
    terminal,
  ].join('|');
}

/**
 * Counts the overs that have started (received an actual delivery) by
 * counting committed ball rows whose frame carries an `overLabel`, i.e.
 * only first deliveries of a new over. Never the legal-balls count:
 * a completed six-ball over leaves the next over unstarted, and a winning
 * wide at 0 legal balls still starts over 1.
 */
export function m4StartedOvers(
  balls: readonly { readonly overLabel?: string | undefined }[],
): number {
  let count = 0;
  for (const ball of balls) {
    if (ball.overLabel !== undefined) {
      count += 1;
    }
  }
  return count;
}

function createInitialM4State(): Omit<M4LiveData, 'submit' | 'refresh'> {
  return {
    predictionsStatus: 'idle',
    predictionsMessage: null,
    current: null,
    confirmedPick: null,
    submitting: false,
    rejection: null,
    leaderboardStatus: 'idle',
    leaderboardMessage: null,
    leaderboard: null,
  };
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim().length > 0
    ? error.message
    : fallback;
}

export function useM4Live(options: M4LiveOptions): M4LiveData {
  const {
    apiBaseUrl,
    matchId,
    token,
    hasSnapshot,
    boundaryKey,
    connectionStatus,
    onAuthExpired,
    fetchImpl,
  } = options;
  const [state, setState] = useState<Omit<M4LiveData, 'submit' | 'refresh'>>(
    createInitialM4State,
  );
  const [refreshGen, setRefreshGen] = useState(0);

  const seqRef = useRef(0);
  const submittingRef = useRef<number | null>(null);
  const loadedBoundaryRef = useRef<string | null>(null);
  // Always reflects the latest boundary key: the stale-response check in
  // submit must see the current value, not the closure's render-time value.
  const boundaryKeyRef = useRef(boundaryKey);
  boundaryKeyRef.current = boundaryKey;

  // The existing connection controller replays committed balls on
  // reconnect; refetch authoritative state once the socket is back.
  const reconnectingRef = useRef(false);
  useEffect(() => {
    if (!hasSnapshot) {
      reconnectingRef.current = false;
    } else if (connectionStatus === 'reconnecting') {
      reconnectingRef.current = true;
    } else if (connectionStatus === 'connected' && reconnectingRef.current) {
      reconnectingRef.current = false;
      setRefreshGen((generation) => generation + 1);
    }
  }, [connectionStatus, hasSnapshot]);

  // An account change (sign-in, sign-out, re-sign-in) must clear any state
  // loaded for the previous account: the new token's requests start fresh
  // from the current boundary, so old responses cannot repopulate it.
  const previousTokenRef = useRef(token);
  useEffect(() => {
    const previous = previousTokenRef.current;
    previousTokenRef.current = token;
    if (previous === token) {
      return;
    }
    submittingRef.current = null;
    loadedBoundaryRef.current = null;
    setState(createInitialM4State());
  }, [token]);

  useEffect(() => {
    if (!hasSnapshot) {
      loadedBoundaryRef.current = null;
      setState((previous) =>
        previous.predictionsStatus === 'idle' &&
        previous.leaderboardStatus === 'idle'
          ? previous
          : createInitialM4State(),
      );
      return;
    }

    const seq = ++seqRef.current;
    // A completed over can leave the same target open until the next delivery.
    const boundaryMoved = loadedBoundaryRef.current !== boundaryKey;
    loadedBoundaryRef.current = boundaryKey;
    if (boundaryMoved) {
      // Keep the prior `current` and `leaderboard` visible while revalidating
      // so over boundaries do not flash empty/closed copy or wipe standings.
      setState((previous) => ({
        ...previous,
        predictionsStatus: 'loading',
        predictionsMessage: null,
        rejection: null,
        leaderboardStatus: 'loading',
        leaderboardMessage: null,
      }));
    }
    let cancelled = false;
    const requestOptions = { apiBaseUrl, matchId, token, fetchImpl };

    void (async () => {
      try {
        const current = await fetchLiveCurrentPrediction(requestOptions);
        if (cancelled || seq !== seqRef.current) {
          return;
        }
        setState((previous) => {
          const pick = previous.confirmedPick;
          const targetStillOpen = current.submissionsOpen &&
            current.eligibleTarget?.innings === pick?.innings &&
            current.eligibleTarget?.over === pick?.over;
          const currentTargetKey = current.eligibleTarget === null
            ? null
            : `${current.eligibleTarget.innings}:${current.eligibleTarget.over}`;
          const rejectionStillCurrent = previous.rejection !== null &&
            (currentTargetKey === null || previous.rejection.targetKey === currentTargetKey);
          return {
            ...previous,
            predictionsStatus: 'ready',
            predictionsMessage: null,
            current,
            confirmedPick: targetStillOpen ? pick : null,
            rejection: rejectionStillCurrent ? previous.rejection : null,
          };
        });
      } catch (error) {
        if (cancelled || seq !== seqRef.current) {
          return;
        }
        if (error instanceof M4AuthError) {
          onAuthExpired();
          return;
        }
        if (error instanceof M4UnavailableError) {
          setState((previous) => ({
            ...previous,
            predictionsStatus: error.retryable ? 'error' : 'unavailable',
            predictionsMessage: error.message,
            current: null,
            confirmedPick: null,
          }));
          return;
        }
        setState((previous) => ({
          ...previous,
          predictionsStatus: 'error',
          predictionsMessage: errorText(
            error,
            'Predictions are temporarily unavailable.',
          ),
        }));
      }
    })();

    void (async () => {
      try {
        const rows = await fetchLiveLeaderboard(requestOptions);
        if (cancelled || seq !== seqRef.current) {
          return;
        }
        setState((previous) => ({
          ...previous,
          leaderboardStatus: 'ready',
          leaderboardMessage: null,
          leaderboard: rows,
        }));
      } catch (error) {
        if (cancelled || seq !== seqRef.current) {
          return;
        }
        if (error instanceof M4AuthError) {
          onAuthExpired();
          return;
        }
        if (error instanceof M4UnavailableError) {
          setState((previous) => ({
            ...previous,
            leaderboardStatus: 'unavailable',
            leaderboardMessage: error.message,
            leaderboard: null,
          }));
          return;
        }
        setState((previous) => ({
          ...previous,
          leaderboardStatus: 'error',
          leaderboardMessage: errorText(
            error,
            'Standings are temporarily unavailable.',
          ),
        }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    apiBaseUrl,
    matchId,
    token,
    fetchImpl,
    hasSnapshot,
    boundaryKey,
    refreshGen,
    onAuthExpired,
  ]);

  const submit = useCallback(
    async (target: M4EligibleTarget, bucket: M4Bucket) => {
      if (submittingRef.current !== null) {
        return;
      }
      const seq = ++seqRef.current;
      const boundaryAtCall = boundaryKeyRef.current;
      const targetKey = `${target.innings}:${target.over}`;
      submittingRef.current = seq;
      setState((previous) => ({
        ...previous,
        submitting: true,
        rejection: null,
      }));
      try {
        const record = await submitLivePrediction(
          { apiBaseUrl, matchId, token, fetchImpl },
          target,
          bucket,
        );
        if (submittingRef.current !== seq) return;
        submittingRef.current = null;
        if (seq !== seqRef.current || boundaryAtCall !== boundaryKeyRef.current) {
          // A boundary read may have finished before the submission committed.
          setState((previous) => ({ ...previous, submitting: false }));
          setRefreshGen((generation) => generation + 1);
          return;
        }
        setState((previous) => ({
          ...previous,
          submitting: false,
          confirmedPick: record,
        }));
        setRefreshGen((generation) => generation + 1);
      } catch (error) {
        if (submittingRef.current !== seq) return;
        submittingRef.current = null;
        if (error instanceof M4AuthError) {
          setState((previous) => ({ ...previous, submitting: false }));
          onAuthExpired();
          return;
        }
        if (seq !== seqRef.current || boundaryAtCall !== boundaryKeyRef.current) {
          setState((previous) => ({ ...previous, submitting: false }));
          setRefreshGen((generation) => generation + 1);
          return;
        }
        if (error instanceof M4RejectionError) {
          setState((previous) => ({
            ...previous,
            submitting: false,
            rejection: { kind: error.kind, message: error.message, targetKey },
          }));
          // Reload the authoritative target; the rejection stays visible for
          // this target (same-boundary refresh keeps current data on screen).
          setRefreshGen((generation) => generation + 1);
          return;
        }
        if (error instanceof M4UnavailableError) {
          setState((previous) => ({
            ...previous,
            submitting: false,
            predictionsStatus: error.retryable ? 'error' : 'unavailable',
            predictionsMessage: error.message,
            current: null,
            confirmedPick: null,
          }));
          return;
        }
        setState((previous) => ({
          ...previous,
          submitting: false,
          predictionsStatus: 'error',
          predictionsMessage: errorText(
            error,
            'Prediction could not be submitted.',
          ),
        }));
      }
    },
    [apiBaseUrl, matchId, token, fetchImpl, onAuthExpired],
  );

  const refresh = useCallback(() => {
    setRefreshGen((generation) => generation + 1);
  }, []);

  return { ...state, submit, refresh };
}
