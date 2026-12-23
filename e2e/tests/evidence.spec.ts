import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import { acceptPrivacy, addPerson, decideOn, joinCourse, openSettings, signIn } from './people.ts';

const csv = (name: string, text: string) => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from(text),
});
// eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of the API's tests
const photo = readFile(new URL('../../apps/api/test/files/field.jpg', import.meta.url));

async function openBoard(page: Page) {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await signIn(page, person.email);
  await acceptPrivacy(page);
  await page.getByRole('link', { name: 'Evidence', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Evidence Board' })).toBeVisible();
  return person;
}

const cardOf = (page: Page, title: string) => page.getByRole('article').filter({ hasText: title });

async function add(
  page: Page,
  file: Parameters<ReturnType<Page['getByLabel']>['setInputFiles']>[0],
) {
  await page.getByLabel('Files to add').setInputFiles(file);
  const dialog = page.getByRole('dialog', { name: 'Add evidence' });
  await dialog.getByRole('checkbox', { name: /^1\.1 / }).click();
  await dialog.getByRole('button', { name: 'Add to the board' }).click();
  await expect(dialog).toBeHidden();
}

test('[FR-EVD-001] [FR-EVD-002] [FR-EVD-006] [FR-EVD-008] a student adds a table and a photo', async ({
  page,
}) => {
  await openBoard(page);
  await expect(page.getByText('Your first photo from the field belongs here.')).toBeVisible();
  await expect(page.getByText('Test data only.')).toBeVisible();
  await expect(page.getByText('0 of 12 outcomes with evidence')).toBeVisible();
  await checkPage(page);

  await page
    .getByLabel('Files to add')
    .setInputFiles(csv('quadrats.csv', 'plot,species\nB-01,Papyrus'));
  const dialog = page.getByRole('dialog', { name: 'Add evidence' });
  await expect(dialog.getByLabel('Title')).toHaveValue('quadrats');
  await dialog.getByRole('button', { name: 'Add to the board' }).click();
  await expect(dialog.getByText('Choose what this is evidence for')).toBeVisible();
  await dialog.getByRole('checkbox', { name: /^1\.1 / }).click();
  await checkPage(page);
  await dialog.getByRole('button', { name: 'Add to the board' }).click();

  const table = cardOf(page, 'quadrats');
  await expect(table.getByText('Draft')).toBeVisible();
  await expect(table.getByText('Papyrus')).toBeVisible();
  await expect(table.getByText('1 row, 2 columns')).toBeVisible();
  await expect(page.getByText('1 of 12 outcomes with evidence')).toBeVisible();

  await add(page, { name: 'river.jpg', mimeType: 'image/jpeg', buffer: await photo });
  const picture = cardOf(page, 'river').locator('img');
  await expect(picture).toBeVisible();
  // It came through, and the security policy let it show.
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(48);
  await checkPage(page);

  // [J16] [FR-ENG-004] With Data-saver on, a photo waits until it is asked for.
  await openSettings(page);
  const saved = page.waitForResponse('**/api/v1/me');
  await page.getByRole('switch', { name: 'Data-saver' }).click();
  expect((await saved).status()).toBe(204);
  await page.goto('/studio/evidence');
  const show = cardOf(page, 'river').getByRole('button', { name: 'Show photo of river' });
  await expect(show).toBeVisible();
  await expect(picture).toBeHidden();
  await checkPage(page);
  await show.click();
  await expect(picture).toBeVisible();
});

test('[FR-EVD-004] [FR-EVD-005] a file that is not what it says is explained', async ({ page }) => {
  await openBoard(page);
  await page.getByLabel('Files to add').setInputFiles(csv('macro.xlsm', 'x'));
  await expect(page.getByText(/type of file we cannot take/).first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Add evidence' })).toBeHidden();

  await add(page, csv('broken.csv', 'a\u0000b'));
  const card = cardOf(page, 'broken');
  await expect(card.getByText('File not accepted')).toBeVisible();
  await expect(card.getByText(/does not match its name/)).toBeVisible();
});

test('[FR-EVD-009] [FR-EVD-010] a newer file waits beside the verified one', async ({ page }) => {
  const person = await openBoard(page);
  await add(page, csv('counts.csv', 'plot\nold'));
  await expect(cardOf(page, 'counts').getByText('Draft')).toBeVisible();
  await decideOn(person, 'verified');
  await page.reload();
  await expect(cardOf(page, 'counts').getByText('Verified')).toBeVisible();

  await page.getByRole('button', { name: 'counts' }).click();
  const dialog = page.getByRole('dialog', { name: 'counts' });
  await expect(dialog.getByRole('button', { name: 'Take it off the board' })).toBeHidden();
  await dialog.getByLabel('The newer file').setInputFiles(csv('counts.csv', 'plot\nnew'));
  await expect(dialog).toBeHidden();
  const card = cardOf(page, 'counts');
  await expect(card.getByText('Version 1 stays verified')).toBeVisible();
  await expect(card.getByText('new', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'counts' }).click();
  await expect(dialog.getByText(/Version 1, .*, verified/)).toBeVisible();
  await checkPage(page);
  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download version 1' }).click();
  expect((await downloading).suggestedFilename()).toBe('counts.csv');
});

test('a student changes and removes evidence', async ({ page }) => {
  await openBoard(page);
  await add(page, csv('notes.csv', 'day\n3'));
  await expect(cardOf(page, 'notes').getByText('Draft')).toBeVisible();
  await page.getByRole('button', { name: 'notes' }).click();
  await page.getByLabel('Title').fill('Field notes, day 3');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Field notes, day 3' }).click();
  await page.getByRole('button', { name: 'Take it off the board' }).click();
  await page.getByRole('button', { name: 'Take it off', exact: true }).click();
  await expect(page.getByText('Your first photo from the field belongs here.')).toBeVisible();
});

test('[FR-WBK-007] a photo and a table from the board stand in the text', async ({ page }) => {
  await openBoard(page);
  await add(page, { name: 'river.jpg', mimeType: 'image/jpeg', buffer: await photo });
  await expect(cardOf(page, 'river').locator('img')).toBeVisible();
  await add(page, csv('quadrats.csv', 'plot,species\nB-01,Papyrus'));
  await expect(cardOf(page, 'quadrats').getByText('1 row, 2 columns')).toBeVisible();
  await page.goto('/studio/courses/RES-202');
  await page.getByRole('button', { name: 'Write: In the field' }).click();

  const editor = page.getByRole('textbox', { name: 'Introduction' });
  await editor.click();
  await page.keyboard.type('By the river');
  for (const title of ['river', 'quadrats']) {
    await page.getByRole('button', { name: 'Add evidence' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add evidence' });
    await expect(dialog.getByRole('button', { name: `Add ${title}` })).toBeVisible();
    await checkPage(page);
    await dialog.getByRole('button', { name: `Add ${title}` }).click();
    await expect(dialog).toBeHidden();
  }
  await expect(editor.locator('img')).toBeVisible();
  await expect(editor.getByText('1 row, 2 columns')).toBeVisible();
  await expect(page.getByText('Saved on this device and online')).toBeVisible();
  await checkPage(page);

  await page.reload();
  await expect(editor.getByText('By the river')).toBeVisible();
  await expect(editor.locator('img')).toBeVisible();
  await expect(editor.getByText('1 row, 2 columns')).toBeVisible();
  // A caption is not the student's writing.
  await expect(page.getByText('3 / ')).toBeVisible();
});
