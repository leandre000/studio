import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, openAs } from './people.ts';

const word = () => crypto.randomUUID().slice(0, 8);

test('[J21] [FR-SLS-001] [FR-SLS-003] [FR-SLS-005] a reviewer reads a lesson, answers and finishes it', async ({
  page,
}) => {
  await openAs(page, await addPerson('reviewer', `Staff ${word()}`), '/ops/learn');
  await expect(page.getByRole('heading', { name: 'Learning Space' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('link', { name: 'Start: Protecting student data' }).click();

  await expect(page.getByRole('heading', { name: 'What counts as personal' })).toBeVisible();
  await expect(page.getByRole('textbox')).toContainText('Keep it in the studio.');
  await page.getByRole('radio', { name: 'The title of a course' }).check();
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByText('Not quite.')).toBeVisible();
  await page.getByRole('radio', { name: 'A photo of a farmer beside a plot' }).check();
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByText('Yes, that’s the one.')).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Mark lesson complete' }).click();
  await expect(page.getByRole('heading', { name: 'Who may open a workbook' })).toBeVisible();

  await page.getByRole('link', { name: 'All lessons' }).click();
  await expect(
    page.getByRole('progressbar', { name: 'Protecting student data, lessons finished' }),
  ).toHaveAttribute('aria-valuetext', '1 of 5');
  await page.getByRole('link', { name: 'Continue: Protecting student data' }).click();
  await expect(page.getByRole('heading', { name: 'Who may open a workbook' })).toBeVisible();
});

test('[J21] [FR-SLS-006] practice looks like the queue and sends nothing', async ({ page }) => {
  await openAs(page, await addPerson('reviewer', `Staff ${word()}`), '/ops/learn');
  await page.getByRole('link', { name: 'Open the practice queue' }).click();
  await expect(page.getByRole('heading', { name: 'Practice queue' })).toBeVisible();
  const sent: string[] = [];
  page.on('request', (request) => {
    if (/review|artifacts|comments/.test(new URL(request.url()).pathname)) sent.push(request.url());
  });

  await page.getByRole('button', { name: /Amina/ }).click();
  await expect(page.getByRole('heading', { name: 'Yield by plot' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: /Verify outcome/ }).click();
  await expect(page.getByText(/We would do the same/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Soil samples' })).toBeVisible();
  await page.getByRole('button', { name: /Verify outcome/ }).click();
  await expect(page.getByText(/We would have asked for a change/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByRole('button', { name: /Amina/ })).toBeVisible();
  expect(sent).toEqual([]);
});

test('[J21] [FR-SLS-002] [FR-SLS-004] [FR-SLS-008] a course lead writes lessons, and gets a certificate', async ({
  page,
}) => {
  const title = `Field safety ${word()}`;
  await openAs(page, await addPerson('course_lead', `Lead ${word()}`), '/admin/learning');
  await expect(page.getByRole('heading', { name: 'Write lessons' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'New lessons' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('textbox', { name: 'What they are about' }).fill('Coming home well.');
  await page.getByRole('textbox', { name: 'Skills' }).fill('field work, safety');
  await page.getByRole('button', { name: 'Add lesson' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Before you leave');
  await page.getByRole('textbox', { name: 'What staff read' }).fill('Say where you go.');
  await page.getByRole('button', { name: 'Add a question' }).click();
  await page.getByRole('textbox', { name: 'Question' }).fill('Who has to know?');
  await page.getByRole('textbox', { name: 'Answer 1' }).fill('Nobody');
  await page.getByRole('textbox', { name: 'Answer 2' }).fill('Somebody who stays');
  await page.getByRole('combobox', { name: 'Which one is right?' }).click();
  await page.getByRole('option', { name: '2. Somebody who stays' }).click();

  await page.getByRole('button', { name: 'Publish version 1' }).click();
  await page.getByRole('button', { name: 'Publish it' }).click();
  await expect(page.getByText('Lesson 1 has a question that is not finished')).toBeVisible();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await page.getByRole('textbox', { name: 'Why' }).fill('They notice when you are late.');
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Publish version 1' }).click();
  await page.getByRole('button', { name: 'Publish it' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.getByRole('button', { name: 'Show the list' }).click();
  await expect(page.getByText(/^Not yet: .*Protecting student data/).first()).toBeVisible();
  await page.getByRole('link', { name: 'Learning Space' }).last().click();
  await page.getByRole('link', { name: `Start: ${title}` }).click();
  await expect(page.getByRole('textbox')).toContainText('Say where you go.');

  await page.getByRole('button', { name: 'Mark lesson complete' }).click();
  await expect(page.getByText(/^You finished all of it/)).toBeVisible();
  await checkPage(page);
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download your certificate' }).click();
  expect((await file).suggestedFilename()).toBe(`Certificate, ${title}.pdf`);
});

test('[J21] [FR-SLS-001] a student finds no Learning Space', async ({ page }) => {
  await openAs(page, await addPerson('student', `Student ${word()}`), '/studio');
  await page.goto('/ops/learn');
  await expect(page.getByRole('heading', { name: 'Learning Space' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/studio$/);
});
