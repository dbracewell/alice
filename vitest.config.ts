import { defineConfig } from 'vitest/config';

// Root project: repo tooling only. Each workspace package runs its own tests (`pnpm -r test`).
export default defineConfig({
  test: {
    name: 'scripts',
    include: ['scripts/**/*.test.ts'],
  },
});
