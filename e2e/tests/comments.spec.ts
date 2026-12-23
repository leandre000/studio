import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import {
  acceptPrivacy,
  addPerson,
  addWorkbook,
  commentOn,
  joinCourse,
  joinStaff,
  setUpTwoStep,
  signIn,
} from './people.ts';

const TEXT = 'We counted ten plots by the river. On the hill we counted ten plots too.';

async function addWriter() {
  const student = await addPerson('student', `Aline ${crypto.randomUUID().slice(0, 8)}`);
  await joinCourse(student, 'RES 202');
  return { student, sectionId: await addWorkbook(student, 'In the field', TEXT) };
}

/** Selects the second "ten plots", as somebody does with a mouse. */
const selectWords = (page: Page) =>
  page.getByRole('textbox', { name: 'Introduction' }).evaluate((element) => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
    const at = text?.textContent?.lastIndexOf('ten plots') ?? -1;
    if (!text || at < 0) throw new Error('The words are not there');
    getSelection()?.setBaseAndExtent(text, at, text, at + 'ten plots'.length);
  });

test('[FR-WBK-009] [FR-FDB-001] staff comment beside the text of a workbook', async ({ page }) => {
  const { student } = await addWriter();
  const reviewer = await addPerson('reviewer', 'Jean Habimana');
  await joinStaff(reviewer, 'reviewer');
  await signIn(page, reviewer.email);
  await setUpTwoStep(page);
  await acceptPrivacy(page);
  await page.getByRole('link', { name: 'Students' }).click();
  const row = page.getByRole('listitem').filter({ hasText: student.fullName });
  await expect(row).toBeVisible();
  await checkPage(page);

  await row.getByRole('link', { name: /^In the field/ }).click();
  await expect(page.getByText('We counted ten plots')).toBeVisible();
  await selectWords(page);
  await expect(page.getByText('“ten plots”')).toBeVisible();
  await page.getByLabel('Your comment').fill('How were these picked?');
  await page.getByRole('button', { name: 'Add comment' }).click();
  const mark = page.locator('.comment-mark');
  await expect(mark).toHaveText('ten plots');
  await expect(page.getByRole('listitem').getByText('How were these picked?')).toBeVisible();
  await checkPage(page);

  await mark.click();
  await page.getByRole('button', { name: 'Settle this' }).click();
  await expect(page.getByText('Settled (1)')).toBeVisible();
});

test('[FR-FDB-003] [FR-FDB-004] a student answers a comment beside the text', async ({ page }) => {
  const { student, sectionId } = await addWriter();
  await commentOn(sectionId, student, await addPerson('reviewer', 'Jean Habimana'), {
    quote: 'ten plots',
    quoteBefore: 'On the hill we counted ',
    body: 'How were these picked?',
  });
  await signIn(page, student.email);
  await acceptPrivacy(page);
  await page.goto('/studio/notifications');
  await page.getByRole('link', { name: /In the field: Introduction/ }).click();
  await expect(page.getByText('How were these picked?')).toBeVisible();
  const mark = page.locator('.comment-mark');
  await expect(mark).toHaveText('ten plots');

  // The mark stays with its words while the student writes, and after that is saved.
  await page.getByRole('textbox', { name: 'Introduction' }).press('ControlOrMeta+Home');
  await page.keyboard.type('In June, ten plots. ');
  await expect(mark).toHaveText('ten plots');
  await expect(page.getByRole('status').getByText('Saved on this device')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Introduction' })).toContainText(
    'hill we counted',
  );
  expect(
    await mark.evaluate((element) => element.previousSibling?.textContent?.endsWith('counted ')),
  ).toBe(true);

  await mark.click();
  await page.getByLabel('Write a reply').fill('With a random number table');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByRole('listitem').getByText('With a random number table')).toBeVisible();
  await page.getByRole('button', { name: "I've updated this" }).click();
  await expect(page.getByText('Updated since')).toBeVisible();
  await checkPage(page);
});
