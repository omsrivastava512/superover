import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  replay,
  validateWeights,
  verifyReplay,
  type CreditedDelivery,
  type OutcomeWeights,
  type ReplayOutcome,
  type ReplayVerification,
} from '../../cricket-domain/src/index.js';
import type { MatchCycleRecord, PersistedBall } from './types.js';

export * from '../../cricket-domain/src/index.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));

/**
 * Resolve and validate the offline-calibrated static outcome weights
 * (`data/krikbuzz_5over_probabilities_final.json`, S06/S14). Fails loudly
 * if missing or invalid — never substitutes a fabricated fallback table.
 */
export function loadCalibratedWeights(customPath?: string): OutcomeWeights {
  const candidates =
    customPath !== undefined
      ? [resolve(customPath)]
      : [
          // Running from TypeScript source (`packages/backend/src/domain.ts`)
          resolve(THIS_DIR, '../../../data/krikbuzz_5over_probabilities_final.json'),
          // Running from compiled JS (`packages/backend/dist/backend/src/domain.js`)
          resolve(THIS_DIR, '../../../../../data/krikbuzz_5over_probabilities_final.json'),
          // Fallback cwd check (repo root)
          resolve(process.cwd(), 'data/krikbuzz_5over_probabilities_final.json'),
        ];

  const found = candidates.find((p) => existsSync(p));
  if (found === undefined) {
    throw new Error(
      `Calibrated probabilities file not found. Searched: ${candidates.join(', ')}`,
    );
  }

  const raw = readFileSync(found, 'utf8');
  const parsed = JSON.parse(raw) as { atomic_joint_probabilities?: OutcomeWeights };
  const weights = parsed.atomic_joint_probabilities;
  if (weights === undefined || typeof weights !== 'object' || weights === null) {
    throw new Error(`Invalid probabilities file "${found}": missing atomic_joint_probabilities`);
  }

  const check = validateWeights(weights);
  if (!check.ok) {
    throw new RangeError(`Invalid calibrated weights in "${found}": ${check.reason}`);
  }
  return weights;
}

/**
 * Thin adapter bridging global monotonic D05 sequence numbers (on wire and in
 * storage) with the isolated cricket domain's 1-based per-match sequence check
 * inside `replay()` and `verifyReplay()` (owner decision Q2).
 *
 * Does not mutate caller-owned records.
 */
export function toPerMatchSeqCredits(
  credits: readonly CreditedDelivery[],
): CreditedDelivery[] {
  return credits.map((credit, index) => ({
    ...credit,
    seq: index + 1,
  }));
}

/**
 * Verifies the D05 global monotonic sequence invariant across persisted balls
 * (including across match loops and restarts): strictly increasing by 1 from 1
 * (or from `expectedStartSeq` when checking a slice).
 */
export function verifyGlobalSeqMonotonic(
  entries: readonly PersistedBall[],
  expectedStartSeq = 1,
): { readonly ok: true } | { readonly ok: false; readonly discrepancy: string } {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const expected = expectedStartSeq + i;
    if (!Number.isInteger(entry.seq) || entry.seq !== expected) {
      return {
        ok: false,
        discrepancy: `global seq at index ${i} is ${entry.seq}, expected ${expected}`,
      };
    }
    if (entry.frame.seq !== entry.seq) {
      return {
        ok: false,
        discrepancy: `frame.seq (${entry.frame.seq}) differs from persisted seq (${entry.seq})`,
      };
    }
    if (entry.credit.seq !== undefined && entry.credit.seq !== entry.seq) {
      return {
        ok: false,
        discrepancy: `credit.seq (${entry.credit.seq}) differs from persisted seq (${entry.seq})`,
      };
    }
  }
  return { ok: true };
}

/**
 * Reconstructs a single match cycle from its persisted canonical credits by
 * remapping global D05 seq numbers to 1-based per-match seq numbers at the
 * domain boundary.
 */
export function replayCycle(
  cycle: Pick<MatchCycleRecord, 'config'>,
  cycleBalls: readonly PersistedBall[],
): ReplayOutcome {
  const adapted = toPerMatchSeqCredits(cycleBalls.map((b) => b.credit));
  return replay(cycle.config, adapted);
}

/**
 * Verifies both sequence forms for a match cycle:
 * 1) Global D05 sequence monotonicity/strict contiguity across `cycleBalls`.
 * 2) Domain T15 field-by-field replay integrity using 1-based per-match seq.
 */
export function verifyCycleReplay(
  cycle: MatchCycleRecord,
  cycleBalls: readonly PersistedBall[],
): ReplayVerification {
  if (cycleBalls.length > 0) {
    const firstSeq = cycleBalls[0]!.seq;
    const globalCheck = verifyGlobalSeqMonotonic(cycleBalls, firstSeq);
    if (!globalCheck.ok) {
      return {
        verified: false,
        discrepancy: globalCheck.discrepancy,
        checksRun: 1,
      };
    }
  }
  const adapted = toPerMatchSeqCredits(cycleBalls.map((b) => b.credit));
  // Align `expected.lastDelivery.seq` with the 1-based per-match sequence used
  // inside domain replay (without mutating persisted state). `scoreDelivery()`
  // omits `seq` on `state.lastDelivery`; if `lastDelivery` is present, its
  // non-seq fields are still verified byte-for-byte against the replayed record.
  const expectedForReplay =
    cycleBalls.length > 0 && cycle.state.lastDelivery !== undefined
      ? {
          ...cycle.state,
          lastDelivery: {
            ...cycle.state.lastDelivery,
            seq: cycleBalls.length,
          },
        }
      : cycle.state;
  return verifyReplay(cycle.config, adapted, expectedForReplay);
}
