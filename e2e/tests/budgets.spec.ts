import { chromium, type Page } from '@playwright/test';
import lighthouse from 'lighthouse';
import { APP_ORIGIN } from '../settings.ts';
import { expect, test } from './fixtures.ts';
import {
  acceptPrivacy,
  addPerson,
  expectStudentHome,
  joinCourse,
  openSettings,
  signIn,
  type Person,
} from './people.ts';

const DEBUG_PORT = 9333;

// One at a time: they share a port, and would slow each other down while being measured.
test.describe.configure({ mode: 'default' });

/** TDB 6.4. Lighthouse makes the browser act like a mid-range phone on 4G. */
const BUDGETS = {
  'largest-contentful-paint': 2500,
  'cumulative-layout-shift': 0.1,
};
const HOME_SCRIPT_BYTES = 250 * 1024;
/** The editor adds about 165 KB, and loads after the rest of the page (docs/decisions.md). */
const WRITING_SCRIPT_BYTES = 400 * 1024;
const INP_MS = 200;

interface Request {
  url: string;
  protocol: string;
  priority: string;
  resourceType: string;
  transferSize: number;
  networkRequestTime: number;
  networkEndTime: number;
}

/** What the times are made of, as a slow run on another computer cannot be repeated here. */
function describeRun(
  metrics: Record<string, number> | undefined,
  computerSpeed: number | undefined,
  requests: readonly Request[],
): string {
  const start = requests[0]?.networkRequestTime ?? 0;
  const since = (time: number) => String(Math.round(time - start));
  return [
    `first paint ${String(metrics?.['firstContentfulPaint'])}, without slowing down: largest paint ${String(metrics?.['observedLargestContentfulPaint'])}, computer speed ${String(computerSpeed)}`,
    ...requests.map((one) =>
      [
        `${since(one.networkRequestTime)}-${since(one.networkEndTime)} ms`,
        `${String(one.transferSize)} B`,
        one.protocol,
        one.priority,
        new URL(one.url).pathname,
      ].join('  '),
    ),
  ].join('\n');
}

async function expectWithinBudgets(
  scriptBytes: number,
  open: (page: Page, student: Person) => Promise<void>,
) {
  const context = await chromium.launchPersistentContext(test.info().outputPath('profile'), {
    args: [`--remote-debugging-port=${DEBUG_PORT}`, '--ignore-certificate-errors'],
    baseURL: APP_ORIGIN,
  });
  const page = await context.newPage();
  const student = await addPerson('student');
  await signIn(page, student.email);
  await acceptPrivacy(page);
  await open(page, student);
  const address = page.url();

  // Lighthouse would sign the student out if it cleared the browser itself.
  const browser = await context.newCDPSession(page);
  await browser.send('Network.clearBrowserCache');
  // The budgets are for a first visit, before the device keeps the studio for offline use.
  await page.goto('about:blank');
  await browser.send('Storage.clearDataForOrigin', {
    origin: APP_ORIGIN,
    storageTypes: 'service_workers,cache_storage',
  });
  const result = await lighthouse(address, {
    port: DEBUG_PORT,
    disableStorageReset: true,
    onlyCategories: ['performance'],
  });
  await context.close();

  expect(result?.lhr.runtimeError).toBeUndefined();
  expect(result?.lhr.finalDisplayedUrl).toBe(address);
  const audits = result?.lhr.audits ?? {};
  for (const [name, limit] of Object.entries(BUDGETS)) {
    const value = audits[name]?.numericValue;
    test.info().annotations.push({ type: name, description: String(value) });
    expect.soft(value, name).toBeLessThanOrEqual(limit);
  }

  const requests = audits['network-requests']?.details as { items: Request[] } | undefined;
  const scripts = requests?.items.filter((item) => item.resourceType === 'Script') ?? [];
  const bytes = scripts.reduce((sum, item) => sum + item.transferSize, 0);
  test.info().annotations.push({ type: 'script bytes', description: String(bytes) });
  console.log(
    test
      .info()
      .annotations.map((one) => `${one.type} ${one.description ?? ''}`)
      .join(', '),
  );
  const metrics = audits['metrics']?.details as { items: Record<string, number>[] } | undefined;
  console.log(
    describeRun(metrics?.items[0], result?.lhr.environment.benchmarkIndex, requests?.items ?? []),
  );
  // An empty total would mean the scripts came from the cache.
  expect(bytes).toBeGreaterThan(10 * 1024);
  expect(bytes).toBeLessThanOrEqual(scriptBytes);
}

test('the student home stays within its speed and size budgets', async () => {
  await expectWithinBudgets(HOME_SCRIPT_BYTES, expectStudentHome);
});

test('[NFR-PERF-001] [NFR-PERF-004] home with a course stays within its speed and size budgets', async () => {
  await expectWithinBudgets(HOME_SCRIPT_BYTES, async (page, student) => {
    await joinCourse(student, 'RES 202');
    await page.goto('/studio');
    await expect(page.getByText('1,000 words to go')).toBeVisible();
  });
});

test('[NFR-PERF-001] the writing page stays within its speed and size budgets', async () => {
  await expectWithinBudgets(WRITING_SCRIPT_BYTES, async (page, student) => {
    await joinCourse(student, 'RES 202');
    await page.goto('/studio/courses/RES-202');
    await page.getByRole('button', { name: 'Write: In the field' }).click();
    await expect(page.getByRole('textbox', { name: 'Introduction' })).toBeVisible();
  });
});

// Lighthouse does not tap anything, so this measures INP by using the page.
test('[NFR-PERF-003] taps and typing are answered within the budget', async ({ page }) => {
  const student = await addPerson('student');
  await signIn(page, student.email);
  await acceptPrivacy(page);
  await expectStudentHome(page, student);

  const slowDown = await page.context().newCDPSession(page);
  await slowDown.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const waits = await page.evaluateHandle(() => {
    const found: number[] = [];
    new PerformanceObserver((list) => {
      for (const event of list.getEntries()) found.push(event.duration);
    }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit);
    return found;
  });
  await openSettings(page);
  await page.getByRole('switch', { name: 'Reduce effects' }).click();
  await page.getByRole('button', { name: 'Light' }).click();
  await page.getByLabel('Name shown on your work').pressSequentially(' Keza');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await expect.poll(() => waits.evaluate((found) => found.length)).toBeGreaterThan(5);
  const slowest = await waits.evaluate((found) => Math.max(...found));
  test.info().annotations.push({ type: 'INP', description: String(slowest) });
  expect(slowest).toBeLessThanOrEqual(INP_MS);
});
