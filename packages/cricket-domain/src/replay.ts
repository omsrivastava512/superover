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
 * - per-record attribution: `inningsNumber`, `overIndex`, `striker` and
 *   `bowler` must agree with the state at application time — this catches
 *   out-of-order and misattributed records;
 * - sequence contiguity when `seq` is present: records carry 1-based
 *   contiguous sequence numbers; a duplicate, missing or out-of-order
 *   record is reported (REPL-023). Without `seq` the durable sequence
 *   allocation is a later workstream (T04/T05, deferred), so duplicate
 *   detection relies on the checkpoint comparison in `verifyReplay`.
 * - every application that is structurally impossible (state divergence,
 *   non-canonical credit, terminal mismatch) is reported via the scorer's
 *   rejection reasons.
 *
 * `verifyReplay` additionally compares the reconstructed state field by
 * field against an expected state (e.g. the live state captured at an
 * over/innings/match checkpoint or the restart snapshot), so a divergent
 * authoritative history is reported as a mismatch, never as success.
 */
import { applyCredited, advanceInnings } from './scorer.js';
import { createMatchState } from './state.js';
import type {
  CreditedDelivery,
  MatchConfig,
  MatchState,
  ReplayOutcome,
  ReplayVerification,
} from './types.js';

/**
 * Reconstruct the authoritative state from a config and a canonical credited
 * history. Halts on the first integrity mismatch (T15): the outcome carries
 * the partial state and a discrepancy description, `ok: false`.
 */
export function replay(config: MatchConfig, credits: readonly CreditedDelivery[]): ReplayOutcome {
  let state = createMatchState(config);
  const hasSeq = credits.some((c) => c.seq !== undefined);

  for (let i = 0; i < credits.length; i++) {
    const credit = credits[i]!;
    const applied = i;

    // Sequence contiguity first (REPL-023): the cheapest, most fundamental
    // duplicate/missing/out-of-order detector. When present, `seq` is a
    // 1-based gap-free global sequence across the whole match.
    if (hasSeq) {
      if (credit.seq === undefined) {
        return { ok: false, state, applied, discrepancy: `record ${i}: missing seq in a sequenced history` };
      }
      if (credit.seq !== i + 1) {
        return {
          ok: false,
          state,
          applied,
          discrepancy: `record ${i}: seq ${credit.seq} is not contiguous (expected ${i + 1}) — duplicate, missing or out-of-order`,
        };
      }
    }

    // Ensure the state is in the innings the record claims (a completed
    // innings-1 closure precedes any innings-2 record).
    if (credit.inningsNumber === 2 && state.inningsNumber === 1) {
      const adv = advanceInnings(state);
      if (!adv.ok) {
        return { ok: false, state, applied, discrepancy: `record ${i}: cannot advance to innings 2 (${adv.rejection})` };
      }
      state = adv.state;
    }
    // Attribution checks (misattribution / out-of-order when seq is absent).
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
    // Apply the credit through the shared canonical path (S12).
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

  const fail = (discrepancy: string): ReplayVerification => {
    checksRun += 1;
    return { verified: false, discrepancy, checksRun };
  };
  const check = (field: string, av: unknown, bv: unknown): ReplayVerification | null => {
    checksRun += 1;
    if (JSON.stringify(av) !== JSON.stringify(bv)) {
      return fail(`field "${field}" differs: replay=${JSON.stringify(av)} expected=${JSON.stringify(bv)}`);
    }
    return null;
  };

  // Match-level fields.
  for (const f of ['inningsNumber', 'battingTeam'] as const) {
    const r = check(`match.${f}`, a[f], b[f]);
    if (r) return r;
  }
  // Innings fields.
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
  // Nested authoritative structures.
  for (const [label, get] of [
    ['batterStats', (m: MatchState) => m.innings.batterStats],
    ['completedInnings', (m: MatchState) => m.completedInnings],
    ['result', (m: MatchState) => m.result],
    ['lastDelivery', (m: MatchState) => m.lastDelivery],
  ] as const) {
    const r = check(label, get(a), get(b));
    if (r) return r;
  }
  return { verified: true, checksRun };
}
