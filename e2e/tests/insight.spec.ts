import { checkPage, expect, test } from './fixtures.ts';
import {
  addCohort,
  addEvidence,
  addPerson,
  addWorkbook,
  joinCourse,
  joinStaff,
  openAs,
  openMore,
  queueEvidence,
} from './people.ts';

async function addStudent(cohort: string) {
  const student = await addPerson('student', `Diane ${crypto.randomUUID().slice(0, 8)}`);
  await joinCourse(student, 'RES 202', cohort);
  for (const outcome of ['1.1', '1.3']) await addEvidence(student, outcome, 'verified');
  await addEvidence(student, '1.2', 'under_review');
  await queueEvidence(student);
  return student;
}

test('[FR-MIL-002] [FR-MIL-003] [FR-ENG-003] a last verification completes a milestone, for both sides', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const student = await addStudent(cohort);
  await addWorkbook(student, 'In the field', 'We counted ten plots.');
  const lead = await addPerson('course_lead');
  await joinStaff(lead, 'course_lead', cohort);
  await openAs(page, lead, '/ops/cohorts');
  await page.getByRole('link', { name: student.fullName }).click();
  await expect(page.getByRole('heading', { name: student.fullName })).toBeVisible();
  await expect(page.getByText('Methodology: 2 of 3 outcomes verified')).toBeAttached();
  await checkPage(page);

  await page.getByRole('link', { name: 'Sent version 1 of Plot counts' }).click();
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('Verified', { exact: true }).first()).toBeVisible();

  const context = await browser.newContext();
  const home = await context.newPage();
  await openAs(home, student, '/studio');
  await expect(home.getByRole('dialog', { name: 'Methodology: done' })).toBeVisible();
  await context.close();
});

test('[FR-ANL-001] [FR-ANL-002] [FR-ANL-003] the overview and analytics show the cohort', async ({
  page,
}) => {
  const cohort = await addCohort();
  const student = await addStudent(cohort);
  const reviewer = await addPerson('reviewer');
  await joinStaff(reviewer, 'reviewer', cohort);
  await openAs(page, reviewer, '/ops');
  await expect(page.getByRole('heading', { name: 'Cohort health' })).toBeVisible();
  const totals = page.getByRole('region', { name: 'Totals' });
  await expect(totals.getByText('waiting for review')).toBeVisible();
  await checkPage(page);

  await openMore(page);
  await page.getByRole('link', { name: 'Analytics' }).click();
  await expect(page.getByRole('heading', { name: 'Outcomes verified, by course' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Dates' }).click();
  await page.getByRole('option', { name: 'Last 16 weeks' }).click();
  await expect(page.getByText(/^Week of /)).toHaveCount(16);
  await page.getByRole('combobox', { name: 'Course' }).click();
  await page.getByRole('option', { name: 'Field Surveys & Data Methods' }).click();
  await expect(page.getByText(/of \d+ students? finished/)).toHaveCount(1);
  await checkPage(page);

  await page.getByRole('link', { name: 'Students', exact: true }).click();
  await page.getByRole('tab', { name: /^On Track/ }).click();
  await expect(page.getByRole('row').filter({ hasText: student.fullName })).toContainText(
    '1 piece waiting for review.',
  );
  await checkPage(page);
});

test('staff find a student or a page from anywhere', async ({ page, isMobile }) => {
  const cohort = await addCohort();
  const student = await addStudent(cohort);
  const reviewer = await addPerson('reviewer');
  await joinStaff(reviewer, 'reviewer', cohort);
  await openAs(page, reviewer, '/ops');
  await expect(page.getByRole('heading', { name: 'Your first steps' })).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: 'Find' }).click();
  else await page.keyboard.press('Control+K');
  const field = page.getByRole('searchbox', { name: 'Page or student' });
  await expect(field).toBeFocused();
  await expect(page.getByRole('list', { name: 'Found' }).getByText('People')).toHaveCount(0);
  await field.fill(student.fullName.slice(0, 10));
  await expect(page.getByRole('link', { name: student.fullName })).toBeVisible();
  await checkPage(page);
  await field.press('Enter');
  await expect(page.getByRole('heading', { name: student.fullName })).toBeVisible();

  await page.goto('/ops');
  await page.getByRole('button', { name: 'Hide this' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Cohort health' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your first steps' })).toHaveCount(0);
});
