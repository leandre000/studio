import { checkPage, expect, test } from './fixtures.ts';
import {
  addCohort,
  addEvidence,
  addPerson,
  joinCourse,
  joinStaff,
  openAs,
  queueEvidence,
} from './people.ts';

test('[FR-ENG-005] a class shares good news, once everybody concerned has said yes', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const aline = await addPerson('student');
  const eric = await addPerson('student', 'Eric Ndayisaba');
  for (const student of [aline, eric]) await joinCourse(student, 'RES 202', cohort);
  const lead = await addPerson('course_lead', 'Claudine Mukamana');
  await joinStaff(lead, 'course_lead', cohort);
  await addEvidence(eric, '1.1', 'under_review');
  await queueEvidence(eric);

  // The course lead opens it for the class.
  const lecturer = await browser.newContext();
  const staff = await lecturer.newPage();
  await openAs(staff, lead, '/ops/cohorts');
  await staff.getByRole('switch', { name: `Pulse for ${cohort}` }).click();
  await checkPage(staff);

  // Eric says yes, and then something of his is verified.
  const hisPhone = await browser.newContext();
  const his = await hisPhone.newPage();
  await openAs(his, eric, '/studio/settings');
  await his.getByRole('switch', { name: 'Pulse' }).click();
  await staff.goto('/ops/queue');
  await staff.getByRole('button', { name: 'Eric Ndayisaba' }).click();
  await staff.getByRole('button', { name: /^Verify outcome/ }).click();
  await expect(staff.getByText('Verified', { exact: true }).first()).toBeVisible();

  // Aline is asked first, and then cheers Eric on.
  await openAs(page, aline, '/studio');
  await page.getByRole('button', { name: 'Turn on Pulse' }).click();
  await expect(page.getByText(/^Eric got/)).toBeVisible();
  await page.getByRole('link', { name: 'See all news' }).click();
  const cheer = page.getByRole('button', { name: 'Cheer Eric on' });
  await cheer.click();
  await expect(cheer).toHaveAttribute('aria-pressed', 'true');
  await checkPage(page);

  await his.goto('/studio/pulse');
  await expect(his.getByText('1 cheer')).toBeVisible();
  await lecturer.close();
  await hisPhone.close();
});
