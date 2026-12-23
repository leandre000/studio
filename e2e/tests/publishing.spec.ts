import type { Browser, Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import {
  addCohort,
  addPerson,
  addWorkbook,
  finishCourse,
  joinCourse,
  joinStaff,
  openAs,
  type Person,
} from './people.ts';

const uniqueName = (first: string) => `${first} ${crypto.randomUUID().slice(0, 8)}`;

interface Class {
  cohort: string;
  student: Person;
  lead: Person;
}
/** A student who has finished a course, and the lead of the cohort. */
async function addClass(): Promise<Class> {
  const cohort = await addCohort();
  const student = await addPerson('student', uniqueName('Aline'));
  await joinCourse(student, 'RES 202', cohort);
  await addWorkbook(
    student,
    'In the field',
    'We counted **ten** plots.\n\n## What we found\n\nBirds.',
  );
  const lead = await addPerson('course_lead', uniqueName('Claire'));
  await joinStaff(lead, 'course_lead', cohort);
  await finishCourse(student, lead);
  return { cohort, student, lead };
}
async function anotherPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}
/** From finished work to the approval of the course lead. Returns the title. */
async function promote(page: Page, staffPage: Page, { student, lead }: Class): Promise<string> {
  const title = uniqueName('Birds of the lake');
  await openAs(page, student, '/studio/portfolio');
  await page.getByRole('button', { name: 'Promote to Complete Research Paper' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('button', { name: 'Bring it together' }).click();
  await expect(page.getByRole('heading', { name: 'What we found' })).toBeVisible();
  await page.getByRole('button', { name: 'Send it for approval' }).click();
  await expect(page.getByText('With your course lead')).toBeVisible();

  await openAs(staffPage, lead, '/ops/publications');
  await staffPage.getByRole('button', { name: title }).click();
  await expect(staffPage.getByRole('heading', { name: 'What we found' })).toBeVisible();
  for (const check of await staffPage.getByRole('checkbox').all()) await check.click();
  await staffPage.getByRole('button', { name: 'Approve this paper' }).click();
  await expect(staffPage.getByText('Approved, not public')).toBeVisible();
  return title;
}
const publish = async (page: Page, readers: string) => {
  await page.reload();
  await page.getByRole('button', { name: 'Choose who can read it' }).click();
  await page.getByRole('radio', { name: readers }).check();
  await page.getByRole('button', { name: 'Publish my paper' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
};
const publicPathOf = async (page: Page, name: string) =>
  (await page.getByRole('link', { name }).getAttribute('href')) ?? '';

test('[J12] [FR-PUB-004] a paper is approved, published with a link, and taken back', async ({
  page,
  browser,
}) => {
  const staffPage = await anotherPage(browser);
  const title = await promote(page, staffPage, await addClass());
  await checkPage(staffPage);
  await publish(page, 'People with the link');
  await checkPage(page);

  const path = await publicPathOf(page, 'Open the page');
  const stranger = await anotherPage(browser);
  await stranger.goto(path);
  await expect(stranger.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(stranger).toHaveTitle(`${title} · RCIL Learning Studio`);
  await checkPage(stranger);
  const file = stranger.waitForEvent('download');
  await stranger.getByRole('button', { name: 'Download the PDF' }).click();
  expect((await file).suggestedFilename()).toBe(`${title}.pdf`);

  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stop sharing' }).click();
  await expect(page.getByText('Only you can read it so far')).toBeVisible();
  expect((await stranger.reload())?.status()).toBe(404);
  await expect(stranger.getByText('We could not find that page')).toBeVisible();
});

test('[J28] [J13] a portfolio page shows what its owner chose, also to a funder', async ({
  page,
  browser,
}) => {
  const people = await addClass();
  const staffPage = await anotherPage(browser);
  const title = await promote(page, staffPage, people);
  await publish(page, 'Everyone who sees my portfolio');
  await page.getByRole('button', { name: 'Make a link' }).click();
  const link = page.getByRole('link', { name: 'See your page' });
  await expect(link).toBeVisible();
  await page.getByRole('switch', { name: 'Plot counts' }).click();
  await checkPage(page);

  const stranger = await anotherPage(browser);
  await stranger.goto((await link.getAttribute('href')) ?? '');
  await expect(stranger.getByRole('heading', { name: people.student.fullName })).toBeVisible();
  await expect(stranger.getByRole('heading', { name: 'Plot counts' })).toBeVisible();
  await checkPage(stranger);
  await stranger.getByRole('link', { name: title }).click();
  await expect(stranger.getByRole('heading', { level: 1, name: title })).toBeVisible();

  await openAs(stranger, await addPerson('funder'), '/impact');
  await expect(stranger.getByRole('link', { name: title })).toBeVisible();
  await checkPage(stranger);
});

test('[FR-ANL-007] RCIL uses a paper, and its author and funders see that', async ({
  page,
  browser,
}) => {
  const staffPage = await anotherPage(browser);
  const title = await promote(page, staffPage, await addClass());
  await staffPage.getByRole('button', { name: title }).click();
  await staffPage.getByRole('button', { name: 'Record a use' }).click();
  const dialog = staffPage.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Record it' }).click();
  await expect(dialog.getByText('Say which one').first()).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Used in' }).click();
  await staffPage.getByRole('option', { name: 'Community initiative' }).click();
  await dialog.getByRole('textbox', { name: 'Its name' }).fill('Bird walks in Huye');
  await checkPage(staffPage);
  await dialog.getByRole('button', { name: 'Record it' }).click();
  await expect(staffPage.getByText(/^Community initiative, since/)).toBeVisible();
  await checkPage(staffPage);

  await page.reload();
  await expect(page.getByText('RCIL uses your work: Bird walks in Huye')).toBeVisible();
  await checkPage(page);
  const funder = await anotherPage(browser);
  await openAs(funder, await addPerson('funder'), '/impact');
  await expect(funder.getByText(/used in RCIL briefs and community work/)).toBeVisible();
  await checkPage(funder);
  await staffPage.getByRole('button', { name: 'Take back: Bird walks in Huye' }).click();
  await expect(staffPage.getByText(/^Not yet\. Record it when/)).toBeVisible();
});

test('[FR-PUB-003] a paper comes back with a request for a change', async ({ page, browser }) => {
  // Without the pages that fly together, and the button that glows for twelve seconds.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const people = await addClass();
  await openAs(page, people.student, '/studio/portfolio');
  const start = page.getByRole('button', { name: 'Promote to Complete Research Paper' });
  await expect(start).toBeVisible();
  await checkPage(page);
  await start.click();
  await page.getByRole('button', { name: 'Bring it together' }).click();
  await expect(page.getByText('Give your paper a title')).toBeVisible();
  await checkPage(page);
  await page.getByRole('textbox', { name: 'Title' }).fill('Birds');
  await page.getByRole('button', { name: 'Bring it together' }).click();
  await expect(page.getByRole('button', { name: 'Send it for approval' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Send it for approval' }).click();
  await expect(page.getByText('With your course lead')).toBeVisible();

  const staffPage = await anotherPage(browser);
  await openAs(staffPage, people.lead, '/ops/publications');
  await staffPage.getByRole('button', { name: 'Birds' }).click();
  await checkPage(staffPage);
  await staffPage.getByRole('button', { name: 'Ask for a change' }).click();
  await staffPage.getByLabel('What has to change?').fill('Name the lake');
  await staffPage.getByRole('button', { name: 'Send it back' }).click();
  await expect(staffPage.getByText('Sent back for a change')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Name the lake')).toBeVisible();
  await page.getByRole('button', { name: 'Put it together again' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Birds');
});

test('[J29] [FR-PUB-007] a report reaches the funder it was released to', async ({
  page,
  browser,
}) => {
  const funder = await addPerson('funder', uniqueName('Marie'));
  const title = uniqueName('Summary');
  await openAs(page, await addPerson('admin'), '/ops/reports');
  await page.getByLabel('Name').fill(title);
  await page.getByLabel('First day').fill('2026-07-01');
  await page.getByLabel('Last day').fill('2026-06-01');
  await page.getByRole('button', { name: 'Create the report' }).click();
  await expect(page.getByText('This is before the first day')).toBeVisible();
  await page.getByLabel('Last day').fill('2026-09-30');
  await page.getByRole('button', { name: 'Create the report' }).click();
  await page.getByRole('button', { name: `Choose who can see ${title}` }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: funder.fullName }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByRole('button', { name: `${funder.fullName}. Choose who can see ${title}` }),
  ).toBeVisible();
  await checkPage(page);

  const other = await anotherPage(browser);
  await openAs(other, funder, '/impact');
  const file = other.waitForEvent('download');
  await other.getByRole('button', { name: `Download the report: ${title}` }).click();
  expect((await file).suggestedFilename()).toBe(`${title}.pdf`);
});
