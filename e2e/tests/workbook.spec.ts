import type { Page } from '@playwright/test';
import { NO_CONNECTION } from '../https.ts';
import { APP_ORIGIN } from '../settings.ts';
import { checkPage, expect, test } from './fixtures.ts';
import {
  acceptPrivacy,
  addPerson,
  joinCourse,
  PASSWORD,
  signIn,
  signOut,
  type Person,
} from './people.ts';

const SAVED = 'Saved on this device and online';

/** Signed in, with the workbook of the first module of RES 202 open. */
async function startWriting(page: Page): Promise<Person> {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await signIn(page, person.email);
  await acceptPrivacy(page);
  await page.goto('/studio/courses/RES-202');
  await page.getByRole('button', { name: 'Write: In the field' }).click();
  await expect(editorOf(page)).toBeVisible();
  return person;
}

const editorOf = (page: Page) => page.getByRole('textbox', { name: 'Introduction' });

test('[J3] [FR-WBK-002] [FR-WBK-004] writing is saved, counted, and there after a reload', async ({
  page,
}) => {
  await startWriting(page);
  await checkPage(page);
  const editor = editorOf(page);
  await editor.click();
  await page.keyboard.insertText('Ten quadrats by the river. '.repeat(100));
  await expect(page.getByText('500 / 4,000 words')).toBeVisible();
  await expect(page.getByText(SAVED)).toBeVisible();
  await page.reload();
  await expect(page.getByText('500 / 4,000 words')).toBeVisible();
  await expect(editor).toContainText('Ten quadrats by the river.');

  await page.goto('/studio/workbook');
  await expect(page.getByRole('link', { name: /In the field.*500 of 4,000 words/ })).toBeVisible();
  await checkPage(page);
});

test('[FR-WBK-001] [FR-WBK-007] formatting and tables survive saving', async ({ page }) => {
  await startWriting(page);
  const editor = editorOf(page);
  await editor.click();
  await page.getByRole('button', { name: 'Heading' }).click();
  await page.keyboard.type('Plots');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type('Papyrus');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Add a table' }).click();
  await page.keyboard.type('Species');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Plot 1');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Plot 2');
  await page.getByRole('button', { name: 'Add a row' }).click();
  await checkPage(page);
  await expect(page.getByText(SAVED)).toBeVisible();
  await page.reload();
  await expect(editor.getByRole('heading', { name: 'Plots' })).toBeVisible();
  await expect(editor.locator('strong')).toHaveText('Papyrus');
  await expect(editor.getByRole('columnheader', { name: 'Species' })).toBeVisible();
  await expect(editor.getByRole('row')).toHaveCount(4);
});

test('[J4] [FR-WBK-010] [NFR-REL-004] nothing is lost without a connection', async ({
  page,
  context,
}) => {
  await startWriting(page);
  const editor = editorOf(page);
  await context.setOffline(true);
  await editor.click();
  await page.keyboard.type('Written in the field');
  await expect(page.getByText('Offline. Saved on this device')).toBeVisible();
  await page.keyboard.type(' and on the bus');
  await context.setOffline(false);
  await expect(page.getByText(SAVED)).toBeVisible();
  await page.reload();
  await expect(editor).toHaveText('Written in the field and on the bus');
});

test('[NFR-REL-004] text that never got online is there on the next visit', async ({ page }) => {
  await startWriting(page);
  const editor = editorOf(page);
  await page.route('**/api/v1/workbooks/*/sections/*', (route) => route.abort());
  await editor.click();
  await page.keyboard.type('Only on this device');
  await expect(page.getByText('Offline. Saved on this device')).toBeVisible();
  await page.unrouteAll();
  await page.reload();
  await expect(editor).toHaveText('Only on this device');
  await expect(page.getByText(SAVED)).toBeVisible();
});

test('[J5] [FR-WBK-003] two devices: the student chooses, and can go back', async ({
  page,
  browser,
}) => {
  const person = await startWriting(page);
  const elsewhere = await browser.newContext({ ignoreHTTPSErrors: true });
  const phone = await elsewhere.newPage();
  await signIn(phone, person.email, PASSWORD);
  await phone.waitForURL('**/studio');
  await phone.goto(page.url());
  await editorOf(phone).click();
  await phone.keyboard.type('From the phone');
  await expect(phone.getByText(SAVED)).toBeVisible();
  await elsewhere.close();

  await editorOf(page).click();
  await page.keyboard.type('From the laptop');
  const dialog = page.getByRole('dialog', { name: 'Which text should stay?' });
  await expect(dialog.getByText('From the phone')).toBeVisible();
  await expect(dialog.getByText('From the laptop')).toBeVisible();
  await checkPage(page);
  await dialog.getByRole('button', { name: 'Keep the text from here' }).click();
  await expect(page.getByText(SAVED)).toBeVisible();
  await expect(editorOf(page)).toHaveText('From the laptop');

  await page.getByRole('button', { name: 'Earlier versions' }).click();
  const versions = page.getByRole('dialog', { name: 'Earlier versions' });
  await versions.getByRole('listitem').last().getByRole('button').click();
  await expect(versions.getByText('From the phone')).toBeVisible();
  await checkPage(page);
  await versions.getByRole('button', { name: 'Bring this version back' }).click();
  await expect(editorOf(page)).toHaveText('From the phone');
  await expect(page.getByText(SAVED)).toBeVisible();
});

test('the page does not move while it saves', async ({ page }) => {
  await startWriting(page);
  const top = async () => (await page.getByRole('heading', { level: 1 }).boundingBox())?.y;
  await expect(page.getByText(SAVED)).toBeVisible();
  const before = await top();
  await editorOf(page).pressSequentially('One');
  await expect(page.getByText('Saving', { exact: true })).toBeVisible();
  expect(await top()).toBe(before);
});

test('[FR-WBK-006] each section has its own text and stage', async ({ page }) => {
  await startWriting(page);
  await editorOf(page).click();
  await page.keyboard.type('One two three');
  await page.getByRole('combobox', { name: 'Stage' }).click();
  await page.getByRole('option', { name: 'Drafting' }).click();
  await page.getByRole('button', { name: /^Findings/ }).click();
  await expect(page.getByRole('textbox', { name: 'Findings' })).toHaveText('');
  await expect(page.getByRole('combobox', { name: 'Stage' })).toHaveText('Outline');
  await page.getByRole('button', { name: /^Introduction.*3 words/ }).click();
  await expect(editorOf(page)).toHaveText('One two three');
  await expect(page.getByText(SAVED)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Stage' })).toHaveText('Drafting');
});

test.describe('without a connection', () => {
  test.use({ serviceWorkers: 'allow' });

  test('[J17] [FR-ENG-007] the studio and a workbook open', async ({ page, context }) => {
    const isReady = () =>
      page.evaluate(async () => (await caches.match('/studio/offline')) !== undefined);
    await startWriting(page);
    const editor = editorOf(page);
    await editor.click();
    await page.keyboard.type('Written in town');
    await expect(page.getByText(SAVED)).toBeVisible();
    await expect.poll(isReady).toBe(true);
    const fonts = await page.evaluate(async () => {
      const kept = await (await caches.open('files')).keys();
      return kept.filter(({ url }) => url.endsWith('.woff2')).length;
    });
    expect(fonts).toBe(4);
    // The place for messages comes a little after the page. It has to be kept as well.
    await expect(page.getByRole('region', { name: /^Notifications/ })).toBeAttached();
    const notKept = await page.evaluate(async () => {
      const kept = await (await caches.open('files')).keys();
      const addresses = new Set(kept.map(({ url }) => url));
      return performance
        .getEntriesByType('resource')
        .map(({ name }) => name)
        .filter((name) => /\/_next\/static\/.*\.(js|woff2)$/.test(name) && !addresses.has(name));
    });
    expect(notKept).toEqual([]);

    await context.addCookies([{ name: NO_CONNECTION, value: '1', url: APP_ORIGIN }]);
    await page.goto('/studio');
    await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
    await checkPage(page);
    await page.getByRole('link', { name: /In the field/ }).click();
    await expect(editor).toHaveText('Written in town');
    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' and in the field');
    await expect(page.getByText('Offline. Saved on this device')).toBeVisible();
    await page.reload();
    await expect(editor).toHaveText('Written in town and in the field');

    await context.clearCookies({ name: NO_CONNECTION });
    await page.reload();
    await expect(page.getByText(SAVED)).toBeVisible();
    await page.reload();
    await expect(editor).toHaveText('Written in town and in the field');
  });
});

test('[FR-ENG-007] signing out leaves no copy of the work on the device', async ({ page }) => {
  const copies = () => page.evaluate(async () => (await (await caches.open('own')).keys()).length);
  await startWriting(page);
  await expect.poll(copies).toBeGreaterThan(0);
  await page.goto('/studio');
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(await copies()).toBe(0);
});

test('[FR-WBK-008] a student cites a source, and the references make themselves', async ({
  page,
}) => {
  await startWriting(page);
  const editor = editorOf(page);
  await editor.click();
  await page.keyboard.type('Papyrus is cut twice a year ');
  await page.getByRole('button', { name: 'Cite a source' }).click();
  await page.getByRole('button', { name: 'Add a new source' }).click();
  const form = page.getByRole('dialog', { name: 'Add a source' });
  await form.getByLabel('Authors').fill('Uwase, A.; Habimana, J.');
  await form.getByLabel('Title').fill('Counting papyrus');
  await form.getByLabel('Year').fill('2023');
  await checkPage(page);
  await form.getByRole('button', { name: 'Add and cite' }).click();
  await expect(editor.getByText('(Uwase & Habimana, 2023)')).toBeVisible();
  await expect(page.getByText(SAVED)).toBeVisible();

  // Corrected once, it is right everywhere.
  await page.getByRole('button', { name: 'Cite a source' }).click();
  await checkPage(page);
  await page.getByRole('button', { name: 'Correct Counting papyrus' }).click();
  const correction = page.getByRole('dialog', { name: 'Correct this source' });
  await correction.getByLabel('Year').fill('2024');
  await correction.getByRole('button', { name: 'Save' }).click();
  // The correction has a button with this name too, and is still there while it saves.
  await page
    .getByRole('dialog', { name: 'Cite a source' })
    .getByRole('button', { name: 'Close' })
    .click();
  await expect(editor.getByText('(Uwase & Habimana, 2024)')).toBeVisible();
  await expect(page.getByText(SAVED)).toBeVisible();

  await page.reload();
  await expect(editor.getByText('(Uwase & Habimana, 2024)')).toBeVisible();
  await page.getByRole('button', { name: 'References' }).click();
  await expect(page.getByText('Uwase, A., & Habimana, J. (2024). Counting papyrus.')).toBeVisible();
  await checkPage(page);
});
