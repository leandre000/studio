import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import { acceptPrivacy, addEvidence, addPerson, joinCourse, signIn } from './people.ts';

const home = (page: Page) => page.getByRole('main');

test('[FR-STU-001] [FR-STU-002] [FR-STU-003] home shows the next step and how far everything is', async ({
  page,
}) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await addEvidence(person, '1.1', 'verified');
  await addEvidence(person, '1.2', 'under_review');
  await signIn(page, person.email);
  await acceptPrivacy(page);

  await expect(page.getByRole('heading', { name: /^(Mwaramutse|Mwiriwe), Aline$/ })).toBeVisible();
  await expect(home(page).getByText('Course 2 of 6')).toBeVisible();
  const outcomes = page.getByRole('region', { name: 'Your outcomes' });
  await expect(outcomes.getByRole('listitem')).toHaveCount(12);
  await expect(outcomes.getByRole('link', { name: /1\.1.*Verified/ })).toBeVisible();
  await expect(outcomes.getByRole('link', { name: /1\.2.*Under Review/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '1 star lit' })).toBeVisible();
  await expect(page.getByText(/% verified, 1 of/)).toBeVisible();
  await checkPage(page);

  await page.getByRole('button', { name: 'Open my workbook' }).click();
  await expect(page.getByRole('textbox', { name: 'Introduction' })).toBeVisible();
});

test('[FR-ENG-001] [FR-STU-004] a student writes, and changes the goal for the week', async ({
  page,
}) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await signIn(page, person.email);
  await acceptPrivacy(page);
  await expect(page.getByText('1,000 words to go')).toBeVisible();

  await page.getByRole('button', { name: 'Open my workbook' }).click();
  await page.getByRole('textbox', { name: 'Introduction' }).fill('We walked along the river');
  await expect(page.getByText('Saved on this device and online')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByText('995 words to go', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Keep writing: In the field' })).toBeVisible();

  await page.getByRole('button', { name: 'Change it' }).click();
  await page.getByLabel('Words a week').fill('500');
  await checkPage(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('495 words to go', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('495 words to go', { exact: true })).toBeVisible();
});
