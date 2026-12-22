import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { APP_ORIGIN } from '../settings.ts';
import { expect, test } from './fixtures.ts';
import { acceptPrivacy, addPerson, expectStudentHome, signIn } from './people.ts';

const DEBUG_PORT = 9333;

/** TDB 6.4. Lighthouse makes the browser act like a mid-range phone on 4G. */
const BUDGETS = {
  'largest-contentful-paint': 2500,
  'cumulative-layout-shift': 0.1,
  // INP needs a real person tapping. This is what Lighthouse measures in its place.
  'total-blocking-time': 200,
};
const SCRIPT_BYTES = 250 * 1024;

test('the student home stays within its speed and size budgets', async () => {
  const context = await chromium.launchPersistentContext(test.info().outputPath('profile'), {
    args: [`--remote-debugging-port=${DEBUG_PORT}`, '--ignore-certificate-errors'],
    baseURL: APP_ORIGIN,
  });
  const page = await context.newPage();
  const student = await addPerson('student');
  await signIn(page, student.email);
  await acceptPrivacy(page);
  await expectStudentHome(page, student);

  // Lighthouse would sign the student out if it cleared the browser itself.
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache');
  const result = await lighthouse(`${APP_ORIGIN}/studio`, {
    port: DEBUG_PORT,
    disableStorageReset: true,
    onlyCategories: ['performance'],
  });
  await context.close();

  expect(result?.lhr.runtimeError).toBeUndefined();
  expect(result?.lhr.finalDisplayedUrl).toBe(`${APP_ORIGIN}/studio`);
  const audits = result?.lhr.audits ?? {};
  for (const [name, limit] of Object.entries(BUDGETS)) {
    const value = audits[name]?.numericValue;
    test.info().annotations.push({ type: name, description: String(value) });
    expect.soft(value, name).toBeLessThanOrEqual(limit);
  }

  const requests = audits['network-requests']?.details as
    { items: { resourceType: string; transferSize: number }[] } | undefined;
  const scripts = requests?.items.filter((item) => item.resourceType === 'Script') ?? [];
  const bytes = scripts.reduce((sum, item) => sum + item.transferSize, 0);
  test.info().annotations.push({ type: 'script bytes', description: String(bytes) });
  // An empty total would mean the scripts came from the cache.
  expect(bytes).toBeGreaterThan(10 * 1024);
  expect(bytes).toBeLessThanOrEqual(SCRIPT_BYTES);
});
