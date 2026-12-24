import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  addCohort,
  addEvidence,
  addPerson,
  addWorkbook,
  commentOn,
  joinCourse,
  joinStaff,
  openAs,
  queueEvidence,
  tellAboutEvidence,
} from './people.ts';

/** Runs in a browser that takes any of it for part of the page, and breaks careless SQL. */
const ATTACK = `Aline');--"><img src=x onerror="window.hit=1"><script>window.hit=1</script>{{7*7}}`;

/** The words are there to read, and nothing came of them. */
async function expectOnlyWords(page: Page) {
  await expect(page.getByRole('main').getByText(`Aline');--`).first()).toBeVisible();
  expect(await page.evaluate(() => 'hit' in window)).toBe(false);
  await expect(page.locator('img[src="x"], [onerror]')).toHaveCount(0);
}

test('[NFR-SEC-003] code typed into names, texts and comments is shown as words', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const student = await addPerson('student', ATTACK);
  const reviewer = await addPerson('reviewer', ATTACK);
  await joinCourse(student, 'RES 202', cohort);
  await joinStaff(reviewer, 'reviewer', cohort);
  await addEvidence(student, '1.1', 'under_review');
  await queueEvidence(student);
  await tellAboutEvidence(student, reviewer, ATTACK);
  const text = `Ten plots. ${ATTACK}`;
  const section = await addWorkbook(student, 'In the field', text);
  await commentOn(section, student, reviewer, {
    quote: 'Ten plots',
    quoteBefore: '',
    body: ATTACK,
  });

  await openAs(page, student, '/studio');
  await expectOnlyWords(page);
  await page.goto('/studio/feedback');
  await expectOnlyWords(page);

  const staff = await browser.newPage();
  await openAs(staff, reviewer, '/ops/queue');
  await expectOnlyWords(staff);
  await staff.goto('/ops/cohorts');
  await expectOnlyWords(staff);
  await staff.getByRole('main').getByRole('link', { name: `Aline');--` }).first().click();
  await staff.getByRole('link', { name: 'In the field' }).click();
  await expect(staff.locator('.comment-mark')).toHaveText('Ten plots');
  await expectOnlyWords(staff);
  await staff.close();
});

test('[J24] [NFR-SEC-003] a page can send to and show from no other address', async ({
  browser,
}) => {
  // A page of its own, because being refused is what is wanted here.
  const page = await browser.newPage();
  await page.goto('/sign-in');
  const refused = await page.evaluate(async () => {
    const found: string[] = [];
    addEventListener('securitypolicyviolation', (event) => {
      found.push(event.effectiveDirective);
    });
    await fetch('https://elsewhere.example/steal').catch(() => undefined);
    document.body.append(Object.assign(new Image(), { src: 'https://elsewhere.example/a.png' }));
    const frame = document.createElement('iframe');
    frame.src = 'https://elsewhere.example/';
    document.body.append(frame);
    document.body.insertAdjacentHTML('beforeend', '<button id="b" onclick="window.hit = 1">');
    document.querySelector<HTMLElement>('#b')?.click();
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { found, hit: 'hit' in window };
  });
  expect(refused.hit).toBe(false);
  expect(refused.found).toEqual(
    expect.arrayContaining(['connect-src', 'img-src', 'frame-src', 'script-src-attr']),
  );
  await page.close();
});
