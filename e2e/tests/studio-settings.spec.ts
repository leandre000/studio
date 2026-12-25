import { text } from 'node:stream/consumers';
import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, openAs } from './people.ts';

test('[FR-ADM-005] an administrator finds an entry in the audit log and takes a copy', async ({
  page,
}) => {
  const admin = await addPerson('admin');
  await openAs(page, admin, '/admin/audit');
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
  await page.getByLabel('Person or item ID').fill('xyz');
  await expect(page.getByText('Give at least the last 4 characters')).toBeVisible();
  await checkPage(page);
  await page.getByLabel('Person or item ID').fill(admin.id);
  await expect(page.getByText('Nothing like this is in the log.')).toBeVisible();

  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export this list' }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe('audit-log.csv');
  expect(await text(await file.createReadStream())).toBe('time,action,by,kind,on');

  await page.getByRole('combobox', { name: 'Action' }).click();
  await page.getByRole('option', { name: 'Settings and exports' }).click();
  await expect(page.getByRole('cell', { name: 'Audit log exported' })).toBeVisible();
  await expect(page.getByRole('button', { name: `user ${admin.id.slice(-4)}` })).toBeVisible();
  await checkPage(page);
});

test('[FR-ADM-006] an administrator sees what a setting may be, and saves the wording of an email', async ({
  page,
}) => {
  await openAs(page, await addPerson('admin'), '/admin/settings');
  await expect(page.getByRole('heading', { name: 'Studio settings' })).toBeVisible();
  await checkPage(page);
  const hours = page.getByLabel('First answer within, in hours');
  await expect(hours).toHaveValue('24');
  await hours.fill('0');
  await page.getByLabel('Largest student file').fill('');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('At least 1')).toBeVisible();
  await expect(page.getByText('Write a whole number')).toBeVisible();
  await checkPage(page);
  await hours.fill('24');
  await page.getByLabel('Largest student file').fill('25');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved', { exact: true })).toBeVisible();

  // How much room is left, and the limits that keep some.
  await expect(page.getByRole('progressbar', { name: 'Room used by files' })).toBeVisible();
  await expect(page.getByLabel('All files of one student, in MB')).toHaveValue('100');

  await page.getByRole('button', { name: 'Edit email wording' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit email wording' });
  await expect(dialog.getByLabel('Subject')).toHaveValue(/invited/);
  await checkPage(page);
  await dialog.getByLabel('Subject').fill('Welcome to the studio');
  await dialog.getByLabel('Text').fill('Hello {name}');
  await dialog.getByRole('button', { name: 'Save this email' }).click();
  await expect(dialog.getByText('{name} cannot be filled in here')).toBeVisible();
  await dialog.getByRole('button', { name: 'Go back to the usual wording' }).click();
  await dialog.getByRole('button', { name: 'Save this email' }).click();
  await expect(page.getByText('Email saved', { exact: true })).toBeVisible();
});
