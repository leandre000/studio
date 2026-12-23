import { text } from 'node:stream/consumers';
import { checkPage, expect, test } from './fixtures.ts';
import { addCohort, addPerson, joinCourse, openAs } from './people.ts';

test('[J15] [FR-ADM-007] an administrator takes out what the studio holds about a student, and erases them', async ({
  page,
}) => {
  const student = await addPerson('student', `Aline ${crypto.randomUUID().slice(0, 8)}`);
  await joinCourse(student, 'RES 101', await addCohort());
  await openAs(page, student, '/studio/evidence');
  await page.getByLabel('Files to add').setInputFiles({
    name: 'quadrats.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('plot,species\nB-01,Papyrus'),
  });
  const adding = page.getByRole('dialog', { name: 'Add evidence' });
  await adding.getByRole('checkbox', { name: /^1\.1 / }).click();
  await adding.getByRole('button', { name: 'Add to the board' }).click();
  await expect(page.getByText('1 row, 2 columns')).toBeVisible();

  await page.context().clearCookies();
  await openAs(page, await addPerson('admin'), '/admin/users');
  await page.getByLabel('Find by name or email').fill(student.fullName);
  await page.getByRole('button', { name: `Manage ${student.fullName}` }).click();
  const managing = page.getByRole('dialog', { name: student.fullName });
  const saving = page.waitForEvent('download');
  await managing.getByRole('button', { name: 'Download their data' }).click();
  // Nothing in it is compressed, so it can be read as it is.
  const zip = await text(await (await saving).createReadStream());
  for (const part of ['evidence/1-v1-quadrats.csv', 'B-01,Papyrus', 'data.json', student.email]) {
    expect(zip).toContain(part);
  }
  expect(zip).toContain('"missingFiles": []');

  await managing.getByRole('button', { name: 'Erase this person' }).click();
  await managing.getByLabel('Type their email address to erase them').fill('somebody@else.test');
  const erase = managing.getByRole('button', { name: 'Erase for good' });
  await expect(erase).toHaveAttribute('aria-disabled', 'true');
  await checkPage(page);
  await managing.getByLabel('Type their email address to erase them').fill(student.email);
  await erase.click();
  await expect(managing).toBeHidden();
  await expect(
    page.getByText('The person and their work are erased', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: `Manage ${student.fullName}` })).toBeHidden();

  await page.goto('/admin/audit');
  await page.getByLabel('Person or item ID').fill(student.id);
  await expect(page.getByText('Person erased')).toBeVisible();
  await expect(page.getByText("A person's data exported")).toBeVisible();
});
