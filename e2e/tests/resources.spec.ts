import type { Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import { acceptPrivacy, addPerson, joinCourse, setUpTwoStep, signIn } from './people.ts';

/** A small PDF file with one line of text on each page. */
function pdfWith(lines: string[]): Buffer {
  const pages = lines.map((_, index) => 4 + index * 2);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${lines.length} /Kids [${pages.map((page) => `${page} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...lines.flatMap((line, index) => {
      const text = `BT /F1 36 Tf 60 200 Td (${line}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 360] /Contents ${5 + index * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
        `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
      ];
    }),
  ];
  let file = '%PDF-1.4\n';
  const starts = objects.map((object, index) => {
    const start = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(start).padStart(10, '0')} 00000 n \n`;
  });
  const table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.join('')}`;
  const end = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF`;
  return Buffer.from(file + table + end);
}

/** Whether something was drawn, and not just a white page. */
const isDrawn = (page: Page) =>
  page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height) ?? {};
    return data?.some((value, index) => index % 4 === 0 && value < 128) ?? false;
  });

test('[FR-EVD-012] [FR-EVD-013] a reviewer adds slides, and a student reads them', async ({
  page,
  browser,
}) => {
  const title = `Quadrats ${crypto.randomUUID().slice(0, 8)}`;
  const reviewer = await addPerson('reviewer');
  await signIn(page, reviewer.email);
  await setUpTwoStep(page);
  await acceptPrivacy(page);
  await page.goto('/ops/resources');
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
  await signIn(studentPage, student.email);
  await acceptPrivacy(studentPage);
  await studentPage.goto('/studio/courses/RES-202');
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
  expect((await download).suggestedFilename()).toBe(`${title}.pdf`);
  await studentPage.context().close();

  await row.getByRole('button', { name: `Remove ${title}` }).click();
  await page.getByRole('button', { name: 'Take it away' }).click();
  await expect(row).toHaveCount(0);
});
