import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import {
  addCohort,
  addPerson,
  addWorkbook,
  commentOn,
  joinCourse,
  joinStaff,
  openAs,
} from './people.ts';

const TEXT = 'We counted ten plots by the river. On the hill we counted ten plots too.';

async function addWriter() {
  const cohort = await addCohort();
  const student = await addPerson('student', `Aline ${crypto.randomUUID().slice(0, 8)}`);
  await joinCourse(student, 'RES 202', cohort);
  return { student, cohort, sectionId: await addWorkbook(student, 'In the field', TEXT) };
}

/** Selects the second "ten plots", as somebody does with a mouse. */
const selectWords = (page: Page) =>
  page.getByRole('textbox', { name: 'Introduction' }).evaluate((element) => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
    const at = text?.textContent?.lastIndexOf('ten plots') ?? -1;
    if (!text || at < 0) throw new Error('The words are not there');
    getSelection()?.setBaseAndExtent(text, at, text, at + 'ten plots'.length);
  });

/** In the list, not in the box where it was written. */
const sentReply = (page: Page) =>
  page.getByRole('listitem').getByRole('paragraph').getByText('With a random number table');

test('[FR-WBK-009] [FR-FDB-001] staff comment beside the text of a workbook', async ({ page }) => {
  const { student, cohort } = await addWriter();
  const reviewer = await addPerson('reviewer', 'Jean Habimana');
  await joinStaff(reviewer, 'reviewer', cohort);
  await openAs(page, reviewer, '/ops');
  await page.getByRole('link', { name: 'Students', exact: true }).click();
  await page.getByRole('link', { name: student.fullName }).first().click();
  await expect(page.getByRole('heading', { name: 'Workbooks' })).toBeVisible();
  await page.getByRole('link', { name: 'In the field' }).click();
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
  await openAs(page, student, '/studio/notifications');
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
  await expect(sentReply(page)).toBeVisible();
  await page.getByRole('button', { name: "I've updated this" }).click();
  await expect(page.getByText('Updated since')).toBeVisible();
  await checkPage(page);
});

test('[FR-FDB-004] two answers sent at the same time both arrive', async ({ page }) => {
  const { student, sectionId } = await addWriter();
  await commentOn(sectionId, student, await addPerson('reviewer', 'Jean Habimana'), {
    quote: 'ten plots',
    quoteBefore: 'On the hill we counted ',
    body: 'How were these picked?',
  });
  await openAs(page, student, '/studio/notifications');
  await page.getByRole('link', { name: /In the field: Introduction/ }).click();
  await page.locator('.comment-mark').click();

  // The page also looks again whenever it counts what is new. Here it has to do without.
  await page.route('**/api/v1/notifications/unread', (route) => route.abort());
  // The second one reaches the studio only after the page shows the first.
  const isShown = Promise.withResolvers<undefined>();
  await page.route('**/api/v1/workbook-comments/*', async (route) => {
    await isShown.promise;
    await route.continue();
  });
  await page.route('**/api/v1/workbook-comments/*/replies', async (route) => {
    await isAsked;
    await route.continue();
  });
  const isAsked = page.waitForRequest((request) => request.method() === 'PATCH');
  await page.getByLabel('Write a reply').fill('With a random number table');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await page.getByRole('button', { name: "I've updated this" }).click();
  await expect(sentReply(page)).toBeVisible();
  isShown.resolve(undefined);
  await expect(page.getByText('Updated since')).toBeVisible();
});
