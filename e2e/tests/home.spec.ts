import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import { addEvidence, addPerson, joinCourse, openAs, openSettings } from './people.ts';

const home = (page: Page) => page.getByRole('main');

test('[FR-STU-001] [FR-STU-002] [FR-STU-003] home shows the next step and how far everything is', async ({
  page,
}) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await addEvidence(person, '1.1', 'verified');
  await addEvidence(person, '1.2', 'under_review');
  await openAs(page, person, '/studio');
  await page.getByRole('button', { name: 'Back to Home' }).click();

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
  await openAs(page, person, '/studio');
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

test('[J8] [FR-ENG-002] [FR-ENG-003] a verified outcome is celebrated once', async ({ page }) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await addEvidence(person, '1.1', 'verified');
  await openAs(page, person, '/studio');

  const moment = page.getByRole('dialog', { name: /: verified$/ });
  await expect(moment.getByText('1 star lit')).toBeVisible();
  await expect(moment.getByText('First star')).toBeVisible();
  // Drawing starts by giving the canvas its real size.
  await expect(moment.locator('canvas')).not.toHaveJSProperty('width', 300);
  await checkPage(page);
  const kept = page.waitForResponse('**/api/v1/me/celebrations');
  await moment.getByRole('button', { name: 'Back to Home' }).click();
  expect((await kept).status()).toBe(204);
  await expect(moment).toBeHidden();

  await page.reload();
  const achievements = page.getByRole('region', { name: 'Your achievements' });
  await expect(achievements.getByText('1 of 7 earned')).toBeVisible();
  await expect(
    achievements
      .getByRole('listitem')
      .filter({ hasText: 'First star' })
      .getByText(/^Earned on/),
  ).toBeVisible();
  await expect(moment).toBeHidden();
});

test('[J16] [FR-ENG-004] [FR-ENG-010] [NFR-USE-006] Calm mode hides everything playful, and effects can be off', async ({
  page,
}) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await openAs(page, person, '/studio');
  await expect(page.getByRole('heading', { name: 'Your achievements' })).toBeVisible();

  await openSettings(page);
  for (const name of ['Calm mode', 'Reduce effects']) {
    const saved = page.waitForResponse('**/api/v1/me');
    await page.getByRole('switch', { name }).click();
    expect((await saved).status()).toBe(204);
  }
  await addEvidence(person, '1.1', 'verified');
  await page.goto('/studio');
  await expect(page.getByRole('heading', { name: 'Your writing' })).toBeVisible();
  await expect(page.getByText('0 of 9,000 words in this course')).toBeVisible();
  await expect(page.getByRole('link', { name: /1\.1.*Verified/ })).toBeVisible();
  for (const name of ['Your achievements', /star/]) {
    await expect(page.getByRole('heading', { name })).toBeHidden();
  }
  await expect(page.getByRole('progressbar', { name: 'Words this week' })).toBeHidden();
  await expect(page.getByRole('dialog')).toBeHidden();
  // Nothing shines through the bar of the phone, now that what is behind it is not blurred.
  const bar = page.locator('.s-nav');
  await expect(bar).toHaveCSS('backdrop-filter', 'none');
  await expect(bar).not.toHaveCSS('background-color', /rgba|\//);
  await checkPage(page);

  // Turned off again, the celebration was only waiting, and it stays still.
  await openSettings(page);
  await page.getByRole('switch', { name: 'Calm mode' }).click();
  await page.goto('/studio');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('canvas')).toHaveJSProperty('width', 300);
});

test('[FR-ENG-006] the guide speaks up once, and is quiet until tomorrow when asked', async ({
  page,
  isMobile,
}) => {
  const person = await addPerson('student');
  await joinCourse(person, 'RES 202');
  await addEvidence(person, '1.1', 'revision_needed');
  await openAs(page, person, '/studio');
  await expect(page.getByRole('heading', { name: /^One change to make/ })).toBeVisible();

  const guide = page.getByRole('complementary', { name: 'Studio Guide' });
  const waiting = guide.getByText(/^One change is waiting/);
  // A phone has no room for it, except on Home.
  if (!isMobile) {
    await page.goto('/studio/journey');
    await expect(waiting).toBeVisible();
    await checkPage(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(waiting).toBeHidden();
    await guide.getByRole('button', { name: 'Ask the Studio Guide' }).click();
    await expect(waiting).toBeVisible();
    await guide.getByRole('button', { name: 'Close' }).click();
    await expect(waiting).toBeHidden();
    await page.goto('/studio');
  }

  await page.getByRole('button', { name: 'Tomorrow is fine' }).click();
  await expect(page.getByRole('heading', { name: 'Rest well' })).toBeVisible();
  await checkPage(page);
  await page.reload();
  await page.getByRole('button', { name: 'Show my next step' }).click();
  await expect(page.getByRole('heading', { name: /^One change to make/ })).toBeVisible();

  await openSettings(page);
  await page.getByRole('switch', { name: 'Calm mode' }).click();
  await expect(guide).toBeHidden();
});
