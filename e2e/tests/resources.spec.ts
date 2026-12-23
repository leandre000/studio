import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, joinCourse, openAs } from './people.ts';
import { isDrawn, pdfWith } from './pdf.ts';

test('[FR-EVD-012] [FR-EVD-013] a reviewer adds slides, and a student reads them', async ({
  page,
  browser,
}) => {
  const title = `Quadrats ${crypto.randomUUID().slice(0, 8)}`;
  const reviewer = await addPerson('reviewer');
  await openAs(page, reviewer, '/ops/resources');
  await expect(page.getByRole('heading', { name: 'Teaching files' })).toBeVisible();
  await checkPage(page);

  await page.getByRole('button', { name: 'Add a file' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a teaching file' });
  await dialog.getByRole('button', { name: 'Add the file' }).click();
  await expect(dialog.getByText('Choose a file first.')).toBeVisible();
  await dialog.getByLabel('The teaching file').setInputFiles({
    name: `${title}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfWith(['Drop the frame', 'Count every plant']),
  });
  await expect(dialog.getByLabel('Title')).toHaveValue(title);
  await dialog.getByLabel('Course').click();
  await page.getByRole('option', { name: /^RES 202/ }).click();
  await dialog.getByLabel('Module').click();
  await page.getByRole('option', { name: '1. In the field' }).click();
  await checkPage(page);
  await dialog.getByRole('button', { name: 'Add the file' }).click();
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row.getByText('Students can open it')).toBeVisible();
  await expect(row.getByText('Slides, PDF, 1 KB')).toBeVisible();
  await checkPage(page);

  const studentPage = await (await browser.newContext()).newPage();
  const student = await addPerson('student');
  await joinCourse(student, 'RES 202');
  await openAs(studentPage, student, '/studio/courses/RES-202');
  await studentPage.getByRole('button', { name: `Open ${title}` }).click();
  const viewer = studentPage.getByRole('dialog', { name: title });
  await expect(viewer.getByText('Page 1 of 2')).toBeVisible();
  await expect(viewer.getByText('Drop the frame')).toBeAttached();
  await expect.poll(() => isDrawn(studentPage)).toBe(true);
  await checkPage(studentPage);
  await viewer.getByRole('button', { name: 'Next page' }).click();
  await expect(viewer.getByText('Page 2 of 2')).toBeVisible();
  await expect(viewer.getByText('Count every plant')).toBeAttached();
  await expect.poll(() => isDrawn(studentPage)).toBe(true);
  const download = studentPage.waitForEvent('download');
  await viewer.getByRole('button', { name: `Download ${title}` }).click();
  // WebKit 27 on Linux writes an underscore where the name has a space.
  const fileName = (await download).suggestedFilename().replace('_', ' ');
  expect(fileName).toBe(`${title}.pdf`);
  await studentPage.context().close();

  await row.getByRole('button', { name: `Remove ${title}` }).click();
  await page.getByRole('button', { name: 'Take it away' }).click();
  await expect(row).toHaveCount(0);
});
