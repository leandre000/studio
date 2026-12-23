import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, joinCourse, openAs } from './people.ts';

/** A course has one draft at a time, so tests that run side by side each take another course. */
const COURSES = {
  phone: { code: 'RES 505', title: 'Qualitative Fieldwork & Research Ethics' },
  desktop: { code: 'RES 404', title: 'Environmental Policy Briefs & Case Analysis' },
} as const;

const addOutcome = async (page: Page, module: string, title: string) => {
  await page.getByRole('button', { name: `Add outcome to ${module}` }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
};

test('[J11] [FR-ADM-001] [FR-ADM-002] an administrator writes a course, publishes it, and changes it for new students', async ({
  page,
  browser,
  isMobile,
}) => {
  const { code, title } = COURSES[isMobile ? 'phone' : 'desktop'];
  await openAs(page, await addPerson('admin'), '/ops/builder');
  await expect(page.getByRole('heading', { name: 'Courses and rubrics' })).toBeVisible();
  await checkPage(page);

  await page.getByRole('button', { name: `Write this course: ${title}` }).click();
  await expect(page.getByRole('heading', { name: `${title}, version 1` })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Research Methods & Applied Writing' }).click();
  await page.getByRole('button', { name: 'Add module' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Asking people');
  await page.getByLabel('Word target').fill('800');
  await page.getByLabel('Deadline').fill('2027-03-01');
  await page.getByRole('button', { name: 'Publish version 1' }).click();
  const publishing = page.getByRole('dialog', { name: 'Publish version 1?' });
  await publishing.getByRole('button', { name: 'Publish it' }).click();
  await expect(publishing.getByText('Module 1 needs at least one outcome')).toBeVisible();
  await publishing.getByRole('button', { name: 'Not yet' }).click();

  await addOutcome(page, 'Asking people', 'Open questions');
  await page.getByLabel('What the student will be able to do').fill('Ask without leading');
  await page.getByRole('button', { name: 'Add a row' }).click();
  await page.getByLabel('What we look for').fill('Questions are open');
  await page.getByLabel('Meets it').fill('Nobody can answer with yes or no');
  await checkPage(page);
  await addOutcome(page, 'Asking people', 'Consent');
  await page.getByRole('button', { name: 'Move up: Consent' }).click();
  await expect(page.getByRole('heading', { name: 'Outcome 1.1' })).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Preview as a student' }).click();
  await expect(page.getByText('Ask without leading')).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Publish version 1' }).click();
  await publishing.getByRole('button', { name: 'Publish it' }).click();
  await expect(page.getByText('Version 1 is published', { exact: true })).toBeVisible();

  const student = await addPerson('student');
  await joinCourse(student, code);
  await page.getByRole('button', { name: `Start version 2: ${title}` }).click();
  await expect(page.getByText('1 student on version 1 will stay there.')).toBeVisible();
  await page.getByRole('button', { name: '1. Asking people' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Listening');
  await page.getByRole('button', { name: 'Publish version 2' }).click();
  await page
    .getByRole('dialog', { name: 'Publish version 2?' })
    .getByRole('button', { name: 'Publish it' })
    .click();
  await expect(page.getByText('Version 2 is published', { exact: true })).toBeVisible();

  const context = await browser.newContext();
  const course = await context.newPage();
  await openAs(course, student, `/studio/courses/${code.replace(' ', '-')}`);
  await expect(course.getByRole('heading', { name: 'Asking people' })).toBeVisible();
  await course.getByText('What reviewers look for').click();
  await expect(course.getByText('Meets it: Nobody can answer with yes or no')).toBeVisible();
  await checkPage(course);
  await context.close();
});
