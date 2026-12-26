/**
 * Injectable randomness (S06, T16; V12/CRIC-038): the domain never uses
 * wall-clock time or global random state. Production injects a fresh
 * (unseeded) source; tests and replay-adjacent simulations inject a seeded
 * source so the same seed + config + draw order reproduce the same
 * proposal sequence exactly.
 */
import type { RngSource } from './types.js';

/**
 * mulberry32: a small, fast, deterministic 32-bit PRNG. Returns a
 * `RngSource` whose `next()` yields uniform doubles in [0, 1).
 *
 * The seed is a 32-bit unsigned integer (any number is coerced via
 * `>>> 0`), so seeded tests stay reproducible across runs.
 */
export function seededRng(seed: number): RngSource {
  let a = seed >>> 0;
  return {
    next() {
      // mulberry32 step.
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
    },
  };
}

/**
 * Fresh, unseeded randomness for production use (S06). Uses the platform's
 * non-cryptographic `Math.random` — the domain's only "random" is injectable
 * by design, so this is the default production source, not a global that
 * pure logic depends on.
 */
export function freshRng(): RngSource {
  return { next: () => Math.random() };
}
