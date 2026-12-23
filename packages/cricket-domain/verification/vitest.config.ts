import { defineConfig } from 'vitest/config';

/**
 * WP4 (T16 Pass 2) — independent verification suite.
 *
 * Runs against the pinned implementation revision (recorded in the
 * verification PR and verification/README.md). Kept in a separate directory
 * with its own config so the implementation's `npm test` suite is untouched
 * and neither suite can weaken the other's assertions (V12, T16, V14).
 * The 120 s timeout bounds the 1,000-trial seeded simulation (CRIC-042:
 * a defective generator must fail, not hang).
 */
export default defineConfig({
  test: {
    include: ['verification/**/*.test.ts'],
    testTimeout: 120_000,
  },
});
