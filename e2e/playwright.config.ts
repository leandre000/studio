import { defineConfig } from '@playwright/test';
import { APP_ORIGIN } from './settings.ts';

const isCi = Boolean(process.env['CI']);

export default defineConfig({
  testDir: 'tests',
  globalSetup: './start-api.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  reporter: isCi ? [['github'], ['list']] : 'list',
  use: { baseURL: APP_ORIGIN, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' } },
    {
      name: 'phone',
      use: {
        viewport: { width: 390, height: 844 },
        colorScheme: 'light',
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command: 'pnpm --filter @studio/web start',
    url: `${APP_ORIGIN}/sign-in`,
    reuseExistingServer: false,
  },
});
