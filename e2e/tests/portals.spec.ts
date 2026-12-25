import { checkPage, expect, test } from './fixtures.ts';
import {
  acceptPrivacy,
  addPerson,
  expectStaffHome,
  expectStudentHome,
  newestLinkFor,
  openAs,
  openSettings,
  PASSWORD,
  setUpTwoStep,
  signIn,
  signOut,
} from './people.ts';

test('[J14] signed out, every portal page leads to signing in', async ({ page }) => {
  for (const path of ['/studio', '/studio/settings', '/ops', '/admin/users', '/impact']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  }
});

test('[J14] [NFR-SEC-002] a student sees only the student portal', async ({ page }) => {
  const person = await addPerson('student');
  await signIn(page, person.email);
  await acceptPrivacy(page);
  await expectStudentHome(page, person);
  await checkPage(page);
  for (const path of ['/ops', '/ops/learn', '/admin/users', '/impact', '/ops/settings']) {
    await page.goto(path);
    await page.waitForURL('/studio');
  }
  await page.goto('/studio/feedback');
  await expect(page.getByRole('heading', { name: 'No feedback yet' })).toBeVisible();
  await page.goto('/studio/nowhere');
  await expect(page.getByRole('heading', { name: 'We could not find that page' })).toBeVisible();
});

const HIDDEN_FROM_REVIEWERS = ['Courses and rubrics', 'Publications', 'Reports', 'People'];

test('[J14] staff see what their role allows', async ({ page }) => {
  await signIn(page, (await addPerson('reviewer')).email);
  await setUpTwoStep(page);
  await acceptPrivacy(page);
  await expectStaffHome(page);
  await checkPage(page);
  await expect(page.getByRole('link', { name: 'Queue', exact: true })).toBeVisible();
  for (const name of HIDDEN_FROM_REVIEWERS) {
    await expect(page.getByRole('link', { name })).toHaveCount(0);
  }
  await page.goto('/admin/users');
  await page.waitForURL('/ops');
});

test('a funder lands on impact', async ({ page }) => {
  await signIn(page, (await addPerson('funder')).email);
  await acceptPrivacy(page);
  await expect(page.getByRole('heading', { name: 'Read their work' })).toBeVisible();
});

test('settings keep a new name and theme', async ({ page }) => {
  await signIn(page, (await addPerson('student')).email);
  await acceptPrivacy(page);
  await openSettings(page);
  await checkPage(page);

  await page.getByLabel('Name shown on your work').fill('Aline Keza');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Aline Keza' })).toBeVisible();

  // [FR-NTF-002] The choice is on the account.
  const mail = page.getByRole('switch', { name: 'Feedback on my work, by email' });
  const chosen = page.waitForResponse('**/api/v1/notification-prefs');
  await mail.click();
  expect((await chosen).status()).toBe(204);

  const root = page.locator('html');
  for (const [name, theme] of [
    ['Blue', 'blue'],
    ['Dark', 'dark'],
    ['White', 'light'],
  ] as const) {
    const saved = page.waitForResponse('**/api/v1/me');
    await page.getByRole('button', { name }).click();
    await expect(root).toHaveAttribute('data-theme', theme);
    expect((await saved).status()).toBe(204);
  }
  const saved = page.waitForResponse('**/api/v1/me');
  await page.getByRole('switch', { name: 'Reduce effects' }).click();
  expect((await saved).status()).toBe(204);
  // The copy in this browser is what stops a flash. The account is what other browsers see.
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Aline Keza' })).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(root).toHaveAttribute('data-effects', 'reduced');
  await expect(mail).not.toBeChecked();
});

test('[FR-ENG-008] sounds and vibration are off until somebody asks for them', async ({ page }) => {
  await page.addInitScript(() => {
    const given = { taps: 0, tones: 0 };
    Object.assign(window, { given });
    Object.defineProperty(navigator, 'vibrate', {
      value: () => {
        given.taps += 1;
        return true;
      },
    });
    const start: unknown = Reflect.get(OscillatorNode.prototype, 'start');
    OscillatorNode.prototype.start = function (...when) {
      given.tones += 1;
      if (typeof start === 'function') Reflect.apply(start, this, when);
    };
  });
  const given = () =>
    page.evaluate(() => (window as unknown as { given: { taps: number; tones: number } }).given);
  await openAs(page, await addPerson('student'), '/studio/settings');
  const press = () => page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Vibration' })).not.toBeChecked();
  await press();
  expect(await given()).toEqual({ taps: 0, tones: 0 });
  await page.getByRole('switch', { name: 'Vibration' }).click();
  await expect(async () => {
    await press();
    expect((await given()).taps).toBeGreaterThan(0);
  }).toPass();
  expect((await given()).tones).toBe(0);
  await page.getByRole('switch', { name: 'Sounds' }).click();
  await expect(async () => {
    await press();
    expect((await given()).tones).toBeGreaterThan(0);
  }).toPass();
  await checkPage(page);
});

test('[FR-AUTH-009] settings sign out other devices', async ({ page, browser }) => {
  const person = await addPerson('student');
  const other = await browser.newPage();
  await signIn(other, person.email);
  await acceptPrivacy(other);
  await expectStudentHome(other, person);
  await signIn(page, person.email);
  await expectStudentHome(page, person);
  await openSettings(page);
  await expect(page.getByText('This device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out everywhere else' }).click();
  await expect(page.getByRole('button', { name: 'Sign out device' })).toHaveCount(0);
  await other.reload();
  await expect(other.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await other.close();
});

test('[J1] [FR-AUTH-003] a changed email works only once it is confirmed', async ({ page }) => {
  const person = await addPerson('student');
  const newEmail = `new-${person.email}`;
  await signIn(page, person.email);
  await acceptPrivacy(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByLabel('New email').fill(newEmail);
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByText('Check your new inbox', { exact: true })).toBeVisible();
  const link = await newestLinkFor(person.email);

  await signOut(page);
  await signIn(page, newEmail);
  await expect(page.getByText('That email and password do not match')).toBeVisible();
  await page.goto(link);
  await page.getByRole('button', { name: 'Confirm this address' }).click();
  await expect(page.getByRole('heading', { name: 'Your new email is confirmed' })).toBeVisible();
  await signIn(page, newEmail);
  await expectStudentHome(page, person);
});

test('[FR-AUTH-005] a student can turn two-step sign-in on and off', async ({ page }) => {
  const person = await addPerson('student');
  await signIn(page, person.email);
  await acceptPrivacy(page);
  await openSettings(page);
  await page.getByRole('link', { name: 'Turn on' }).click();
  await setUpTwoStep(page);
  await expectStudentHome(page, person);
  await openSettings(page);
  await page.getByRole('button', { name: 'Turn off' }).click();
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Turn it off' }).click();
  await expect(page.getByRole('link', { name: 'Turn on' })).toBeVisible();
});

test('on a phone, the pages that do not fit in the bar are under "You"', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAs(page, await addPerson('student'), '/studio/settings');
  await page
    .getByRole('navigation', { name: 'More' })
    .getByRole('link', { name: 'Portfolio' })
    .click();
  await expect(page.getByText('Your finished work will live here')).toBeVisible();
  await checkPage(page);
});
