import { defineConfig } from '@playwright/test';

/** The automatic people on the test site. See live/everybody.spec.ts. */
export default defineConfig({
  testDir: 'live',
  outputDir: 'test-results/live',
  workers: 1,
  // A site that slept needs its time, and so does the internet.
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env['SITE'],
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    // Anybody can read what a public repository keeps, and a trace holds passwords.
    trace: 'off',
    launchOptions: { args: ['--ignore-certificate-errors'] },
  },
});
