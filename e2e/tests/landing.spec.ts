import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, openAs, signIn } from './people.ts';

const THEMES = [
  ['Blue', 'blue'],
  ['Dark', 'dark'],
  ['White', 'light'],
] as const;

test('the first page tells what the studio is, in every theme', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Learn research by doing it.' })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Theme' });
  await menu.click();
  for (const [name, theme] of THEMES) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await checkPage(page);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'Theme' })).toBeHidden();
  await expect(menu).toBeFocused();
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('[FR-ENG-004] a theme chosen before signing in goes to the account', async ({
  page,
  browser,
}) => {
  const person = await addPerson('student');
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('button', { name: 'Blue', exact: true }).click();
  await signIn(page, person.email);
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/me') && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: /^Accept and/ }).click();
  expect((await saved).status()).toBe(204);

  const elsewhere = await browser.newContext({ ignoreHTTPSErrors: true });
  const other = await elsewhere.newPage();
  await openAs(other, person, '/studio');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'blue');
  await elsewhere.close();
});

test('[NFR-CMP-001] everybody can read the policies', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Our policies' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy notice' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(5);
  await checkPage(page);
  // What Render leads to, because it cannot pass on the start page itself.
  await page.goto('/welcome');
  await expect(page.getByRole('link', { name: 'Our policies' })).toBeVisible();
});

test('who is signed in goes on from the first page to the studio', async ({ page }) => {
  await openAs(page, await addPerson('student'), '/');
  await page.waitForURL('/studio');
});

test('[FR-ENG-007] installing asks the browser, or says how', async ({ page }) => {
  await page.goto('/');
  const install = page.getByRole('button', { name: 'Install the app' });
  await install.click();
  await expect(page.getByText('On this device:')).toBeVisible();
  await checkPage(page);

  await page.evaluate(() => {
    const question = new Event('beforeinstallprompt');
    dispatchEvent(
      Object.assign(question, {
        prompt: () => {
          document.title = 'Asked';
          return Promise.resolve();
        },
      }),
    );
  });
  await install.click();
  await expect(page).toHaveTitle('Asked');
});

test.describe('without a connection', () => {
  test.use({ serviceWorkers: 'allow' });
  test('[FR-ENG-007] staff see that a page needs one', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright can cut only Chrome off from its pages');
    await openAs(page, await addPerson('reviewer'), '/ops');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await context.setOffline(true);
    await page.goto('/ops/queue');
    await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible();
    await checkPage(page);
  });
});
