import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, joinCourse, openAs } from './people.ts';

test('[FR-STU-001] [FR-CRS-001] a student follows the journey into a course', async ({ page }) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await openAs(page, person, '/studio');

  await page.getByRole('link', { name: 'Journey' }).click();
  await expect(page.getByRole('heading', { name: 'Your research journey' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(6);
  await expect(page.getByRole('link', { name: /Research Paper.*Opens later/ })).toBeVisible();
  await checkPage(page);

  // On a wide screen the map lies over the whole page, but not over the button.
  await page.getByRole('link', { name: 'Open RES 202' }).click();
  await expect(page.getByRole('heading', { name: 'Field Surveys & Data Methods' })).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: /Field Surveys.*12 outcomes/ }).click();
  await expect(page.getByRole('heading', { name: 'Field Surveys & Data Methods' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Journey' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Real-World Lens')).toBeVisible();
  await expect(page.getByText('4,000 words to write')).toBeVisible();
  await expect(page.getByText('Random quadrats', { exact: true })).toBeVisible();
  await checkPage(page);

  await page.getByRole('heading', { name: 'In the field' }).click();
  await expect(page.getByText('Random quadrats', { exact: true })).toBeHidden();

  await page.getByRole('link', { name: 'Research Methods & Applied Writing' }).click();
  await expect(page.getByText('This course opens later.')).toBeVisible();
});

test('a course that is still empty says so', async ({ page }) => {
  await openAs(page, await addPerson('student'), '/studio/courses/RES-303');
  await expect(page.getByRole('heading', { name: 'Still being written' })).toBeVisible();
  await page.goto('/studio/courses/RES-999');
  await expect(page.getByRole('heading', { name: 'We could not find that page' })).toBeVisible();
});
