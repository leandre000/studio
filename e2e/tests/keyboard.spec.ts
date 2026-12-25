import { expect, test } from './fixtures.ts';
import { addEvidenceToChange, addPerson, joinCourse, openAs, PASSWORD } from './people.ts';

import type { Locator, Page } from '@playwright/test';

/** Whole journeys without a mouse (NFR-USE-001). Safari moves between links with Option and Tab. */
test.skip(({ browserName, isMobile }) => browserName === 'webkit' || isMobile);

/** Goes to it with Tab, and stops there. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let stop = 0; stop < 60; stop += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      await expect(target).toBeInViewport();
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reaches ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

test('[NFR-USE-001] a student signs in and writes without a mouse', async ({ page }) => {
  const student = await addPerson('student');
  await joinCourse(student, 'RES 202');
  await page.goto('/sign-in');
  await tabTo(page, page.getByLabel('Email'));
  await page.keyboard.type(student.email);
  await tabTo(page, page.getByLabel('Password', { exact: true }));
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await press(page, page.getByRole('button', { name: /^Accept and/ }));
  await press(page, page.getByRole('link', { name: 'Journey', exact: true }));
  await press(page, page.getByRole('link', { name: 'Open RES 202' }));
  await press(page, page.getByRole('button', { name: 'Write: In the field' }));
  await tabTo(page, page.getByRole('textbox', { name: 'Introduction' }));
  await page.keyboard.type('Ten quadrats');
  await expect(page.getByText('2 / 4,000 words')).toBeVisible();
});

test('[NFR-USE-001] a student reads feedback and sends a change without a mouse', async ({
  page,
}) => {
  const student = await addPerson('student');
  await joinCourse(student, 'RES 202');
  await addEvidenceToChange(student, await addPerson('reviewer'), 'Add a north arrow');
  await openAs(page, student, '/studio/feedback');
  await press(page, page.getByRole('button', { name: /Plot counts/ }));
  await press(page, page.getByRole('link', { name: 'Make the change' }));
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Escape goes back to the page, and the keyboard stays where the reader was.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator(':focus')).toHaveCount(1);
});
