import { defineConfig, devices } from '@playwright/test';

// 3.5 Automated System Tests (web): browser tests against a deployed app.
// Not part of `npm test` or CI; run with `npm run test:e2e -w src/client`.
// Outputs go to test-results/ and playwright-report/ (both gitignored).
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: './test-results',
  // The production app is shared with the teaching staff; keep the load low.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: './playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'https://campusborrow-web.vercel.app',
    screenshot: 'only-on-failure',
    // A trace would record the typed password in its action log, so it stays off.
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
