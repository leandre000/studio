import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  acceptPrivacy,
  addPerson,
  codeFor,
  expectHome,
  invite,
  newestLinkFor,
  PASSWORD,
  setUpTwoStep,
  signIn,
} from './people.ts';

// A blocked script, style or picture shows up here, so every test also checks the CSP.
test.beforeEach(({ page }) => {
  page.on('console', (message) => {
    expect.soft(message.text()).not.toMatch(/Content Security Policy|Hydration|hydrat/);
  });
  page.on('pageerror', (error) => {
    expect.soft(error.message).toBe('');
  });
});

test('[J1] [FR-AUTH-002] [FR-AUTH-003] [NFR-CMP-001] a student joins from an invitation', async ({
  page,
  browser,
}) => {
  const office = await browser.newPage();
  await signIn(office, (await addPerson('admin')).email);
  await setUpTwoStep(office);
  await acceptPrivacy(office);
  const student = await invite(office, 'Keza Ineza');
  await office.close();

  await page.goto(student.link);
  await expect(page.getByRole('heading', { name: 'Welcome, Keza Ineza' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(student.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create my account' }).click();
  await acceptPrivacy(page);
  await expectHome(page, student);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, student.email);
  await expectHome(page, student); // The notice is shown once.

  await page.goto(student.link);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
});

for (const role of ['reviewer', 'course_lead', 'admin'] as const) {
  test(`[J2] [FR-AUTH-005] a ${role} cannot go on without two-step sign-in`, async ({ page }) => {
    const person = await addPerson(role);
    await signIn(page, person.email);
    await expect(page.getByRole('heading', { name: 'Add two-step sign-in' })).toBeVisible();
    await page.goto('/');
    const { secret, codes } = await setUpTwoStep(page);
    await acceptPrivacy(page);
    await expectHome(page, person);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, person.email);
    await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
    await page.getByLabel('6-digit code').fill('000000');
    await page.getByRole('button', { name: 'Verify and sign in' }).click();
    await expect(page.getByText('That code did not work')).toBeVisible();
    await page.getByLabel('6-digit code').fill(await codeFor(secret));
    await page.getByRole('button', { name: 'Verify and sign in' }).click();
    await expectHome(page, person);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, person.email);
    await page.getByRole('button', { name: 'Use a recovery code' }).click();
    await page.getByLabel('Recovery code').fill(codes[0] ?? '');
    await page.getByRole('button', { name: 'Verify and sign in' }).click();
    await expectHome(page, person);
  });
}

test('[FR-AUTH-001] a wrong password is refused in plain words', async ({ page }) => {
  await signIn(page, (await addPerson('student')).email, 'not the password');
  await expect(page.getByText('That email and password do not match')).toBeVisible();
  await expect(page.getByLabel('Email')).not.toHaveValue('');
});

test('[FR-AUTH-004] a forgotten password is replaced from an emailed link', async ({ page }) => {
  const person = await addPerson('student');
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Email').fill(person.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  await page.goto(await newestLinkFor(person.email));
  await page.getByLabel('New password').fill('a longer walk to the marsh');
  await page.getByRole('button', { name: 'Set password and continue' }).click();
  await acceptPrivacy(page);
  await expectHome(page, person);
});

test('says so when the studio cannot be reached', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  await signIn(page, 'aline@example.test');
  await expect(page.getByText('We could not reach the studio')).toBeVisible();
});

const SCREENS = {
  '/sign-in': 'Sign in',
  '/forgot-password': 'Send reset link',
  '/new-password#x': 'Set password and continue',
  '/invitation#x': 'Go to sign in',
  '/verify-email#x': 'Confirm this address',
};
for (const [path, action] of Object.entries(SCREENS)) {
  test(`[J22] [NFR-USE-007] ${path} is accessible, with one main action`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.s-btn--primary')).toContainText(action);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    for (const control of await page.locator('button, a, input').all()) {
      const box = await control.boundingBox();
      expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(48);
      expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(48);
    }
    const overflow = await page.evaluate(() => document.body.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test('every page has the security headers', async ({ request }) => {
  const headers = (await request.get('/sign-in')).headers();
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['content-security-policy']).not.toContain('unsafe');
  expect(headers).toMatchObject({
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
  });
});
