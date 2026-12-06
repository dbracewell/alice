import { defineConfig } from '@playwright/test';

// E2E runs against the unpackaged build in out/ (see the electron-testing skill: release
// fuses disable the inspector flags Playwright needs). `pnpm test:e2e` builds first.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
});
