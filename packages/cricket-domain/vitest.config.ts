import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Seeded randomized simulation runs are bounded (see generator tests) so a
    // defective generator fails fast instead of hanging.
    testTimeout: 30_000,
  },
});
