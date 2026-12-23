import type { Browser, Page } from '@playwright/test';
import type { CourseCode } from '@studio/shared';
import { checkPage, expect, test } from './fixtures.ts';
import {
  acceptPrivacy,
  addEvidence,
  addPerson,
  joinCourse,
  joinStaff,
  newestLinkFor,
  setUpTwoStep,
  signIn,
  tellAboutEvidence,
  type Person,
} from './people.ts';

const COURSE: CourseCode = 'RES 202';

/** The tests share one cohort, so each finds its own student by name. */
const uniqueName = () => `Eric ${crypto.randomUUID().slice(0, 8)}`;

async function addFile(page: Page): Promise<Person> {
  const student = await addPerson('student', uniqueName());
  await joinCourse(student, COURSE);
  await signIn(page, student.email);
  await acceptPrivacy(page);
  await page.goto('/studio/evidence');
  await page.getByLabel('Files to add').setInputFiles({
    name: 'Plot map.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('plot,x,y\nA-03,12,40'),
  });
  const dialog = page.getByRole('dialog', { name: 'Add evidence' });
  await dialog.getByRole('checkbox', { name: /^2\.1 / }).click();
  await dialog.getByRole('button', { name: 'Add to the board' }).click();
  await expect(page.getByRole('article').getByText('Draft')).toBeVisible();
  await page.getByRole('button', { name: 'Plot map' }).click();
  return student;
}

async function sendIt(page: Page, note: string) {
  await page.getByRole('button', { name: 'Send for review' }).click();
  await page.getByLabel('A note for your reviewer').fill(note);
  await checkPage(page);
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect(page.getByRole('article').getByText('Under Review')).toBeVisible();
}

async function openQueue(browser: Browser, role: 'reviewer' | 'course_lead') {
  const person = await addPerson(role, `Staff ${crypto.randomUUID().slice(0, 8)}`);
  await joinStaff(person, role);
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, person.email);
  await setUpTwoStep(page);
  await acceptPrivacy(page);
  await page.getByRole('link', { name: 'Queue' }).click();
  await expect(page.getByRole('heading', { name: 'Evidence queue' })).toBeVisible();
  return { person, page, context };
}

async function find(page: Page, student: Person) {
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Student').fill(student.fullName);
  await checkPage(page);
  await page.getByRole('button', { name: 'Show these' }).click();
  await page.getByRole('button', { name: student.fullName }).click();
  await expect(page.getByRole('heading', { name: 'Plot map' })).toBeVisible();
}

test('[J7] [J8] [FR-REV-003] [FR-FDB-001] [FR-FDB-004] a change is asked for, made and verified', async ({
  page,
  browser,
}) => {
  const student = await addFile(page);
  await sendIt(page, 'Is the scale right?');

  const { page: queue, context } = await openQueue(browser, 'reviewer');
  await find(queue, student);
  await expect(queue.getByText('Is the scale right?')).toBeVisible();
  await expect(queue.getByText('A-03')).toBeVisible();
  await checkPage(queue);
  await queue.getByRole('button', { name: 'Request revision' }).click();
  await expect(queue.getByText('to change')).toBeVisible();
  await queue.getByLabel(/^Note to Eric/).fill('Add a north arrow');
  await queue.getByRole('button', { name: 'Request revision' }).click();
  await expect(queue.getByText('Sent back with your note', { exact: true })).toBeVisible();

  await page.goto(await newestLinkFor(student.email));
  await expect(page.getByText('Next step')).toBeVisible();
  await expect(page.getByText('Add a north arrow').first()).toBeVisible();
  await checkPage(page);
  await page.getByLabel('Write a reply').fill('Top right?');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByRole('listitem').getByText('Top right?')).toBeVisible();
  await page.getByRole('link', { name: 'Make the change' }).click();
  await sendIt(page, 'It is there now');

  await queue.reload();
  await find(queue, student);
  await expect(queue.getByText('Top right?')).toBeVisible();
  await expect(queue.getByText('Sent again since')).toBeVisible();
  // [FR-REV-004] Without the mouse, and not while typing.
  await queue.getByLabel(/^Note to Eric/).fill('Very clear');
  await queue.getByRole('heading', { name: 'Plot map' }).click();
  await queue.keyboard.press('v');
  await expect(queue.getByText('Verified', { exact: true }).first()).toBeVisible();
  await context.close();

  // [FR-NTF-001] In the studio as well as by email.
  await page.goto('/studio/notifications');
  await page.getByRole('link', { name: /^New: Your evidence was verified/ }).click();
  await expect(page.getByText('Very clear')).toBeVisible();
  await expect(page.getByText('Verified')).toBeVisible();
});

test('[J9] [FR-REV-002] [FR-REV-005] a course lead gives a review to somebody', async ({
  page,
  browser,
}) => {
  const student = await addFile(page);
  await sendIt(page, '');
  const reviewer = await openQueue(browser, 'reviewer');
  const lead = await openQueue(browser, 'course_lead');
  await find(lead.page, student);
  await lead.page.getByRole('button', { name: /^Assign/ }).click();
  const dialog = lead.page.getByRole('dialog', { name: 'Who reviews this?' });
  await dialog.getByLabel('Reviewer').click();
  await lead.page.getByRole('option', { name: reviewer.person.fullName }).click();
  await checkPage(lead.page);
  await dialog.getByRole('button', { name: 'Assign' }).click();
  await expect(lead.page.getByText('Assigned', { exact: true })).toBeVisible();

  // The link in the email opens that review.
  await reviewer.page.goto(await newestLinkFor(reviewer.person.email));
  await expect(reviewer.page.getByRole('heading', { name: 'Plot map' })).toBeVisible();
  await expect(reviewer.page.getByRole('button', { name: /^Assign/ })).toHaveCount(0);
  await reviewer.context.close();
  await lead.context.close();
});

test('[FR-NTF-001] a student sees what is new, and marks it as read', async ({ page }) => {
  const student = await addPerson('student');
  await joinCourse(student, COURSE);
  await addEvidence(student, '2.1', 'under_review');
  await addEvidence(student, '2.1', 'under_review');
  await tellAboutEvidence(student, await addPerson('reviewer'), 'Very clear');
  await signIn(page, student.email);
  await acceptPrivacy(page);

  await page.getByRole('link', { name: /^Notifications ?, 2 new$/ }).click();
  const news = page.getByRole('link', { name: /^New: A new message for you/ });
  await expect(news).toHaveCount(2);
  await checkPage(page);
  // Opening one reads that one.
  await news.first().click();
  await expect(page.getByText('Very clear')).toBeVisible();
  // A phone has the bell on the home page only.
  await page.goto('/studio');
  await page.getByRole('link', { name: /^Notifications ?, 1 new$/ }).click();
  await expect(news).toHaveCount(1);
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(news).toHaveCount(0);
  await expect(page.getByRole('listitem').getByText('A new message for you')).toHaveCount(2);
});
