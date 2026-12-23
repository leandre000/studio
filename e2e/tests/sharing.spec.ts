import { checkPage, expect, test } from './fixtures.ts';
import {
  addCohort,
  addDraft,
  addPerson,
  addWorkbook,
  joinCourse,
  joinStaff,
  openAs,
  type Person,
} from './people.ts';

const uniqueName = (first: string) => `${first} ${crypto.randomUUID().slice(0, 8)}`;

async function addStudent(cohort: string): Promise<Person> {
  const student = await addPerson('student', uniqueName('Diane'));
  await joinCourse(student, 'RES 202', cohort);
  return student;
}
async function addLead(cohort: string): Promise<Person> {
  const lead = await addPerson('course_lead');
  await joinStaff(lead, 'course_lead', cohort);
  return lead;
}

test('[FR-WBK-009] a course lead gives one section to somebody outside the cohort', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const student = await addStudent(cohort);
  await addWorkbook(student, 'In the field', 'We counted ten plots.');
  const reviewer = await addPerson('reviewer', uniqueName('Solange'));
  await openAs(page, await addLead(cohort), '/ops/cohorts');
  await page.getByRole('link', { name: student.fullName }).click();
  await page.getByRole('link', { name: 'In the field' }).click();
  await page.getByRole('button', { name: 'Give this section to a reviewer' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Reviewer' }).click();
  await page.getByRole('option', { name: reviewer.fullName }).click();
  await dialog.getByRole('button', { name: 'Assign' }).click();
  await expect(page.getByText(`${reviewer.fullName} reviews this section too.`)).toBeVisible();
  await checkPage(page);

  const context = await browser.newContext();
  const other = await context.newPage();
  await openAs(other, reviewer, '/ops/cohorts');
  const given = other.getByRole('link', { name: /In the field: Introduction/ });
  await expect(given).toBeVisible();
  await checkPage(other);
  await given.click();
  await expect(other.getByText('We counted ten plots.')).toBeVisible();
  await other.getByLabel('Your comment').fill('How were these picked?');
  await other.getByRole('button', { name: 'Add comment' }).click();
  await expect(other.getByRole('listitem').getByText('How were these picked?')).toBeVisible();
  await context.close();
});

test('[J26] [FR-FDB-005] classmates give feedback on a draft that the course lead opened', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const student = await addStudent(cohort);
  const title = uniqueName('Plot map');
  await addDraft(student, title);
  await openAs(page, await addLead(cohort), '/ops/cohorts');
  await page.getByRole('link', { name: student.fullName }).click();
  await page.getByRole('switch', { name: title }).click();
  await expect(page.getByText('Open to classmates', { exact: true })).toBeVisible();
  await checkPage(page);

  const context = await browser.newContext();
  const classmate = await context.newPage();
  await openAs(classmate, await addStudent(cohort), '/studio/evidence');
  await classmate.getByRole('link', { name: title }).click();
  await expect(classmate.getByText(`A draft by ${student.fullName}`)).toBeVisible();
  await classmate.getByLabel('What works').fill('The map is clear');
  await classmate.getByLabel('What you would change').fill('Name the units');
  await checkPage(classmate);
  await classmate.getByRole('button', { name: /^Send to/ }).click();
  await expect(classmate.getByText('What I would change: Name the units')).toBeVisible();

  await openAs(classmate, student, '/studio/feedback');
  await classmate.getByRole('button', { name: title }).click();
  await expect(classmate.getByText('From a classmate')).toBeVisible();
  await expect(classmate.getByText('Peer Reviewed')).toBeVisible();
  await checkPage(classmate);
  await context.close();
});
