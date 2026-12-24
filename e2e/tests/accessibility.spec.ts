import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import {
  addCohort,
  addEvidence,
  addPerson,
  addWorkbook,
  joinCourse,
  joinStaff,
  openAs,
  queueEvidence,
} from './people.ts';

/** What the audit in docs/accessibility.md names as the main screens. */
const STUDENT_PAGES = [
  '/studio',
  '/studio/courses/RES-202',
  '/studio/workbook',
  '/studio/evidence',
  '/studio/feedback',
  '/studio/portfolio',
];
const STAFF_PAGES = ['/ops', '/ops/queue', '/ops/cohorts', '/ops/analytics', '/ops/live'];

async function addClass() {
  const cohort = await addCohort();
  const student = await addPerson('student');
  await joinCourse(student, 'RES 202', cohort);
  await addEvidence(student, '1.1', 'under_review');
  await queueEvidence(student);
  await addWorkbook(student, 'In the field', 'We counted ten plots by the river.');
  const reviewer = await addPerson('reviewer', 'Jean Habimana');
  await joinStaff(reviewer, 'reviewer', cohort);
  return { student, reviewer };
}

/** 360 px is the smallest phone. 320 px is a desktop page at 400% zoom (WCAG 1.4.10). */
async function expectNoSidewaysScrolling(page: Page, pages: string[]) {
  for (const path of pages) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 640 });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(wide, `${path} at ${width} px`).toBeLessThanOrEqual(0);
    }
  }
}

test('[NFR-USE-001] [NFR-USE-004] every main page fits the smallest screen', async ({
  page,
  browser,
}, { project }) => {
  test.skip(project.name === 'desktop', 'The phone project does this in the same browser');
  const { student, reviewer } = await addClass();
  await openAs(page, student, '/studio');
  await expectNoSidewaysScrolling(page, STUDENT_PAGES);
  const staff = await browser.newPage();
  await openAs(staff, reviewer, '/ops');
  await expectNoSidewaysScrolling(staff, STAFF_PAGES);
  await staff.close();
});

test('[NFR-USE-001] the keyboard skips the menu, and leads to what is on the page', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'Safari moves between links with Option and Tab');
  const { reviewer } = await addClass();
  await openAs(page, reviewer, '/ops/queue');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the page' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('main').locator(':focus')).toBeVisible();
  await checkPage(page);
});
