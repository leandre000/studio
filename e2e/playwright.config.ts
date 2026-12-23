import { defineConfig } from '@playwright/test';
import { APP_ORIGIN, STORAGE_ORIGIN, WEB_PORT } from './settings.ts';

const isCi = Boolean(process.env['CI']);

const BUDGETS = '**/budgets.spec.ts';
const DESKTOP = { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' } as const;
const PHONE = {
  viewport: { width: 390, height: 844 },
  colorScheme: 'light',
  hasTouch: true,
  isMobile: true,
} as const;

/** Chrome checks the certificate of a service worker's script by itself. */
const CHROME = { launchOptions: { args: ['--ignore-certificate-errors'] } };

export default defineConfig({
  testDir: 'tests',
  globalSetup: './start-api.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  reporter: isCi ? [['github'], ['list']] : 'list',
  use: {
    baseURL: APP_ORIGIN,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    // Requests that pass through one cannot be stopped by a test. Tests about it allow it.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', testIgnore: BUDGETS, use: { ...DESKTOP, ...CHROME } },
    { name: 'phone', testIgnore: BUDGETS, use: { ...PHONE, ...CHROME } },
    { name: 'firefox', testIgnore: BUDGETS, use: { ...DESKTOP, browserName: 'firefox' } },
    { name: 'safari', testIgnore: BUDGETS, use: { ...PHONE, browserName: 'webkit' } },
    // Alone and last, so that other tests do not slow it down.
    {
      name: 'budgets',
      testMatch: BUDGETS,
      dependencies: ['desktop', 'phone', 'firefox', 'safari'],
    },
  ],
  webServer: {
    command: 'pnpm --filter @studio/web start',
    url: `http://localhost:${WEB_PORT}/sign-in`,
    env: { STORAGE_ORIGIN },
    reuseExistingServer: false,
  },
});
