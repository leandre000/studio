import { checkPage, expect, test } from './fixtures.ts';
import { addPerson, openAs } from './people.ts';

const uniqueName = (word: string) => `${word} ${crypto.randomUUID().slice(0, 8)}`;

test('[FR-ADM-003] an administrator makes a cohort, invites a student and turns an account off', async ({
  page,
}) => {
  const admin = await addPerson('admin', 'Jeanne Uwera');
  const reviewer = await addPerson('reviewer', uniqueName('Jean'));
  const cohort = uniqueName('Cohort');
  const student = uniqueName('Grace');
  await openAs(page, admin, '/admin/users');
  await expect(page.getByRole('heading', { name: 'Everyone with an account' })).toBeVisible();
  await checkPage(page);

  await page.getByRole('button', { name: 'New cohort' }).click();
  const making = page.getByRole('dialog', { name: 'New cohort' });
  await making.getByLabel('Name').fill(cohort);
  await making.getByLabel('First day').fill('2027-01-11');
  await making.getByLabel('Last day, if known').fill('2027-01-01');
  await making.getByRole('checkbox', { name: `${reviewer.fullName}, reviewer` }).click();
  await making.getByRole('button', { name: 'Save the cohort' }).click();
  await expect(making.getByText('This is before the first day')).toBeVisible();
  await checkPage(page);
  await making.getByLabel('Last day, if known').fill('2027-12-10');
  await making.getByRole('button', { name: 'Save the cohort' }).click();
  const row = page.getByRole('listitem').filter({ hasText: cohort });
  await expect(row).toContainText('11 January 2027 to 10 December 2027');
  await expect(row).toContainText(`0 students. Looked after by ${reviewer.fullName}`);

  const invite = page.getByRole('region', { name: 'Invite one person' });
  await invite.getByLabel('Full name').fill(student);
  await invite.getByLabel('Email').fill(`${student.replace(' ', '.')}@example.test`);
  await invite.getByLabel('Cohort').click();
  await page.getByRole('option', { name: cohort }).click();
  await invite.getByRole('button', { name: 'Send the invitation' }).click();
  await expect(row).toContainText('1 student.');

  await page.getByLabel('Find by name or email').fill(student);
  const person = page.getByRole('row').filter({ hasText: student });
  await expect(person).toContainText('Invited');
  await expect(person).toContainText(cohort);
  await person.getByRole('button', { name: `Manage ${student}` }).click();
  const managing = page.getByRole('dialog', { name: student });
  await expect(managing.getByRole('checkbox', { name: /^RES 101/ })).toBeChecked();
  await checkPage(page);
  await managing.getByRole('checkbox', { name: /^RES 202/ }).click();
  await managing.getByRole('button', { name: 'Save changes' }).click();
  await expect(managing).toBeHidden();
  await person.getByRole('button', { name: `Manage ${student}` }).click();
  await expect(managing.getByRole('checkbox', { name: /^RES 202/ })).toBeChecked();

  // [FR-AUTH-002] For somebody whom an email does not reach.
  await managing.getByRole('button', { name: 'Hand over a link' }).click();
  const handing = page.getByRole('dialog', { name: `A link for ${student}` });
  await handing.getByRole('button', { name: 'Make a new link' }).click();
  await expect(handing.getByRole('img', { name: `Code for ${student}` })).toBeVisible();
  await checkPage(page);
  await handing.getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('button', { name: 'Hand over invitations' }).click();
  const all = page.getByRole('dialog', { name: 'Invitations to hand over' });
  await all.getByLabel('Cohort').click();
  await page.getByRole('option', { name: cohort }).click();
  await all.getByRole('button', { name: 'Make the links' }).click();
  await expect(all.getByRole('list', { name: 'Links' })).toContainText(student);
  await all.getByRole('button', { name: 'Close' }).first().click();

  await person.getByRole('button', { name: `Manage ${student}` }).click();
  await managing.getByRole('button', { name: 'Turn the account off' }).click();
  await expect(person).toContainText('Turned off');
});

test('[FR-ADM-003] an administrator puts people who were invited earlier on a course, as a class', async ({
  page,
}) => {
  const student = await addPerson('student', uniqueName('Keza'));
  const cohort = uniqueName('Class');
  await openAs(page, await addPerson('admin'), '/admin/users');
  await page.getByRole('button', { name: 'New cohort' }).click();
  const making = page.getByRole('dialog', { name: 'New cohort' });
  await making.getByLabel('Name').fill(cohort);
  await making.getByLabel('First day').fill('2027-01-11');
  await making.getByRole('button', { name: 'Save the cohort' }).click();

  await page.getByRole('button', { name: `Students of ${cohort}` }).click();
  const adding = page.getByRole('dialog', { name: `Students of ${cohort}` });
  await adding.getByRole('checkbox', { name: student.fullName }).click();
  await adding.getByRole('button', { name: 'Add to these courses' }).click();
  await expect(adding.getByText('Choose at least one course')).toBeVisible();
  await checkPage(page);
  await adding.getByRole('checkbox', { name: /^RES 101/ }).click();
  await adding.getByRole('button', { name: 'Add to these courses' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: cohort })).toContainText('1 student.');
});

test('[FR-ADM-004] a list with a mistake invites nobody, and a good one everybody', async ({
  page,
}) => {
  const name = uniqueName('Claudine');
  const email = `${name.replace(' ', '.')}@example.test`;
  await openAs(page, await addPerson('admin'), '/admin/users');
  await page.getByRole('button', { name: 'Invite from a CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite from a CSV' });
  const send = async (text: string) => {
    await dialog.getByLabel('The list of people').setInputFiles({
      name: 'people.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(text),
    });
    await dialog.getByRole('button', { name: 'Send the invitations' }).click();
  };
  await send(`name,email,role\n${name},${email},boss`);
  await expect(dialog.getByText('Nobody was invited yet.')).toBeVisible();
  await expect(dialog.getByText(/^Line 2: the role has to be/)).toBeVisible();
  await checkPage(page);
  await send(`name,email,role\n${name},${email},funder`);
  await expect(dialog).toBeHidden();
  await page.getByLabel('Find by name or email').fill(name);
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Funder');
});
