/**
 * Deterministic replay and integrity verification (T15, S12, S13, REPL-023).
 *
 * `replay` reconstructs the authoritative match state from a match config and
 * its canonical credited-delivery history: it runs the *same* credit
 * application the live scorer uses (`applyCredited`), with no fresh RNG and
 * no re-adjudication (S12/S06). Innings advancement is derived from the
 * history (a completed innings-1 closure that has not yet produced a result
 * means the next record belongs to innings 2).
 *
 * Integrity checks (a mismatch HALTS; it is never passed as a successful
 * match):
 * - config must be a valid match setup; empty history still validates config;
 * - per-record attribution: `matchId`, `inningsNumber`, `overIndex`, `striker`
 *   and `bowler` must agree with the state at application time;
 * - when `seq` is present it is an opaque monotonic marker (D05/W02): values
 *   must be strictly increasing positive integers. Gaps are allowed. The pure
 *   domain does not allocate `seq` and does not require a 1-based gap-free
 *   run. Without `seq`, identical successive deliveries cannot be told apart
 *   from a duplicated record; attribution and terminal checks remain.
 *
 * `verifyReplay` compares the reconstructed state with an expected state by
 * canonical deep equality, including `config`. `seq` on `lastDelivery` is
 * ignored when only one side carries it, because live scoring does not
 * allocate sequence numbers.
 */
import { applyCredited, advanceInnings, statePreconditionError } from './scorer.js';
import { createMatchState, matchConfigError } from './state.js';
import type {
  CreditedDelivery,
  MatchConfig,
  MatchState,
  ReplayOutcome,
  ReplayVerification,
} from './types.js';

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aKeys = Object.keys(a as Record<string, unknown>).sort();
    const bKeys = Object.keys(b as Record<string, unknown>).sort();
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key, i) => key === bKeys[i] && deepEqual(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
    ));
  }
  return false;
}

function lastDeliveryEqual(a: CreditedDelivery | undefined, b: CreditedDelivery | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  const { seq: aSeq, ...aRest } = a;
  const { seq: bSeq, ...bRest } = b;
  if (aSeq !== undefined && bSeq !== undefined && aSeq !== bSeq) return false;
  return deepEqual(aRest, bRest);
}

/**
 * Reconstruct the authoritative state from a config and a canonical credited
 * history. Halts on the first integrity mismatch (T15): the outcome carries
 * the partial state and a discrepancy description, `ok: false`.
 */
export function replay(config: MatchConfig, credits: readonly CreditedDelivery[]): ReplayOutcome {
  const configErr = matchConfigError(config);
  if (configErr) {
    return {
      ok: false,
      state: {
        config,
        inningsNumber: 1,
        battingTeam: 0,
        innings: {
          teamRuns: 0,
          wickets: 0,
          extras: 0,
          legalBalls: 0,
          striker: '',
          nonStriker: '',
          bowler: '',
          batterStats: {},
          nextBatterIndex: 2,
          currentOverIndex: 0,
          currentOverRuns: 0,
          currentOverLegalBalls: 0,
          isChase: false,
        },
        completedInnings: [],
      },
      applied: 0,
      discrepancy: `invalid config: ${configErr}`,
    };
  }

  let state = createMatchState(config);
  const hasSeq = credits.some((c) => c.seq !== undefined);
  let lastSeq = 0;

  for (let i = 0; i < credits.length; i++) {
    const credit = credits[i]!;
    const applied = i;

    if (hasSeq) {
      if (credit.seq === undefined) {
        return { ok: false, state, applied, discrepancy: `record ${i}: missing seq in a sequenced history` };
      }
      if (!Number.isInteger(credit.seq) || credit.seq <= lastSeq) {
        return {
          ok: false,
          state,
          applied,
          discrepancy: `record ${i}: seq ${credit.seq} is not strictly increasing (previous ${lastSeq}) — duplicate or out-of-order`,
        };
      }
      lastSeq = credit.seq;
    }

    if (credit.matchId !== config.matchId) {
      return {
        ok: false,
        state,
        applied,
        discrepancy: `record ${i}: matchId ${credit.matchId} disagrees with config ${config.matchId}`,
      };
    }

    if (credit.inningsNumber === 2 && state.inningsNumber === 1) {
      const adv = advanceInnings(state);
      if (!adv.ok) {
        return { ok: false, state, applied, discrepancy: `record ${i}: cannot advance to innings 2 (${adv.rejection})` };
      }
      state = adv.state;
    }
    if (credit.inningsNumber !== state.inningsNumber) {
      return {
        ok: false,
        state,
        applied,
        discrepancy: `record ${i}: inningsNumber ${credit.inningsNumber} disagrees with state innings ${state.inningsNumber}`,
      };
    }
    const inn = state.innings;
    if (credit.overIndex !== inn.currentOverIndex) {
      return {
        ok: false,
        state,
        applied,
        discrepancy: `record ${i}: overIndex ${credit.overIndex} disagrees with state over ${inn.currentOverIndex}`,
      };
    }
    if (credit.striker !== inn.striker) {
      return {
        ok: false,
        state,
        applied,
        discrepancy: `record ${i}: striker ${credit.striker} disagrees with state striker ${inn.striker}`,
      };
    }
    if (credit.bowler !== inn.bowler) {
      return {
        ok: false,
        state,
        applied,
        discrepancy: `record ${i}: bowler ${credit.bowler} disagrees with state bowler ${inn.bowler}`,
      };
    }
    const r = applyCredited(state, credit);
    if (!r.ok) {
      return {
        ok: false,
        state,
        applied,
        discrepancy: `record ${i}: credit rejected (${r.rejection})`,
      };
    }
    state = r.state;
  }

  const precondition = statePreconditionError(state);
  if (precondition) {
    return { ok: false, state, applied: credits.length, discrepancy: `reconstructed state malformed: ${precondition}` };
  }
  return { ok: true, state, applied: credits.length };
}

/**
 * Verify a canonical history against an expected authoritative state
 * (T15 restart/checkpoint check): replay, then compare field by field.
 * Any divergent or malformed history is reported, never passed.
 */
export function verifyReplay(
  config: MatchConfig,
  credits: readonly CreditedDelivery[],
  expected: MatchState,
): ReplayVerification {
  const out = replay(config, credits);
  if (!out.ok) {
    return {
      verified: false,
      ...(out.discrepancy !== undefined ? { discrepancy: out.discrepancy } : {}),
      checksRun: out.applied,
    };
  }
  let checksRun = out.applied;
  const a = out.state;
  const b = expected;

  const check = (field: string, av: unknown, bv: unknown): ReplayVerification | null => {
    checksRun += 1;
    if (!deepEqual(av, bv)) {
      return {
        verified: false,
        discrepancy: `field "${field}" differs: replay=${JSON.stringify(av)} expected=${JSON.stringify(bv)}`,
        checksRun,
      };
    }
    return null;
  };

  const configCheck = check('config', a.config, b.config);
  if (configCheck) return configCheck;

  for (const f of ['inningsNumber', 'battingTeam'] as const) {
    const r = check(`match.${f}`, a[f], b[f]);
    if (r) return r;
  }
  for (const f of [
    'teamRuns',
    'wickets',
    'extras',
    'legalBalls',
    'striker',
    'nonStriker',
    'bowler',
    'nextBatterIndex',
    'currentOverIndex',
    'currentOverRuns',
    'currentOverLegalBalls',
    'isChase',
    'target',
  ] as const) {
    const r = check(`innings.${f}`, a.innings[f], b.innings[f]);
    if (r) return r;
  }
  for (const [label, get] of [
    ['batterStats', (m: MatchState) => m.innings.batterStats],
    ['completedInnings', (m: MatchState) => m.completedInnings],
    ['result', (m: MatchState) => m.result],
  ] as const) {
    const r = check(label, get(a), get(b));
    if (r) return r;
  }
  checksRun += 1;
  if (!lastDeliveryEqual(a.lastDelivery, b.lastDelivery)) {
    return {
      verified: false,
      discrepancy: `field "lastDelivery" differs: replay=${JSON.stringify(a.lastDelivery)} expected=${JSON.stringify(b.lastDelivery)}`,
      checksRun,
    };
  }
  return { verified: true, checksRun };
}
