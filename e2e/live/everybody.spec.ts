/**
 * Automatic people who use the studio as real ones would, in a real browser and on a real site:
 *
 *   SITE=https://... DATABASE_URL_E2E_ADMIN=postgres://... pnpm --filter @studio/e2e robots
 *
 * An administrator writes a course, and invites a reviewer, a course lead, a funder and a student, who has a phone.
 * They go through a course together, up to a published paper. Then everything of theirs is
 * erased. It refuses a database with real people. One visit each, so no load on the host.
 */
import { readFile } from 'node:fs/promises';
import { devices, expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { acceptPrivacy, expectStaffHome, setUpTwoStep, signIn } from '../tests/people.ts';
import {
  addAdministrator,
  disconnect,
  emailOf,
  keepSecret,
  nameOf,
  password,
  refuseRealPeople,
  removeRobots,
} from './robots.ts';

type Robot = 'administrator' | 'reviewer' | 'lead' | 'funder' | 'student';
const STAFF = [
  ['reviewer', 'Reviewer'],
  ['lead', 'Course lead'],
  ['funder', 'Funder'],
] as const;
const COHORT = nameOf('class');
const MODULE = nameOf('module');
const PAPER = nameOf('paper');
const REPORT = nameOf('report');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of the API's tests
const photo = readFile(new URL('../../apps/api/test/files/field.jpg', import.meta.url));

/** The one they write themselves, or the first one where all are written already. */
let course = { code: 'RES 101', title: 'Research Methods & Applied Writing' };

const pages = new Map<Robot, Page>();
const problems: string[] = [];

const pageOf = (robot: Robot): Page => {
  const page = pages.get(robot);
  if (!page) throw new Error(`The ${robot} is not here yet`);
  return page;
};

async function newDevice(browser: Browser, who: string): Promise<Page> {
  const { baseURL } = test.info().project.use;
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const context = await browser.newContext({
    ...(baseURL && { baseURL }),
    ignoreHTTPSErrors: true,
    ...(who === 'student'
      ? { viewport, userAgent, isMobile, hasTouch }
      : { viewport: { width: 1440, height: 900 } }),
  });
  const page = await context.newPage();
  page.on('pageerror', ({ message }) => problems.push(`${who}: ${message}`));
  page.on('response', (answer) => {
    if (answer.status() >= 500) {
      problems.push(`${who}: ${answer.status()} from ${new URL(answer.url()).pathname}`);
    }
  });
  return page;
}

async function invite(admin: Page, robot: Robot, role: string): Promise<void> {
  const form = admin.getByRole('region', { name: 'Invite one person' });
  await form.getByLabel('Full name').fill(nameOf(robot));
  await form.getByLabel('Email').fill(emailOf(robot));
  await form.getByRole('combobox', { name: 'Role' }).click();
  await admin.getByRole('option', { name: role, exact: true }).click();
  if (robot === 'student') {
    await form.getByRole('combobox', { name: 'Cohort' }).click();
    await admin.getByRole('option', { name: COHORT }).click();
    await form.getByRole('checkbox', { checked: true }).click();
    await form.getByRole('checkbox', { name: `${course.code}, ${course.title}` }).click();
  }
  await form.getByRole('button', { name: 'Send the invitation' }).click();
  await expect(form.getByLabel('Email')).toHaveValue('');
}

/** As an administrator does it who sends links by WhatsApp. */
async function linkFor(admin: Page, robot: Robot): Promise<string> {
  await admin.getByLabel('Find by name or email').fill(nameOf(robot));
  await admin.getByRole('button', { name: `Manage ${nameOf(robot)}` }).click();
  await admin
    .getByRole('dialog', { name: nameOf(robot) })
    .getByRole('button', { name: 'Hand over a link' })
    .click();
  const handing = admin.getByRole('dialog', { name: `A link for ${nameOf(robot)}` });
  const answering = admin.waitForResponse(
    (answer) => answer.request().method() === 'POST' && answer.url().includes('/api/v1/'),
  );
  await handing.getByRole('button', { name: 'Make a new link' }).click();
  const { links } = (await (await answering).json()) as { links: { link: string }[] };
  await expect(handing.getByRole('img', { name: `Code for ${nameOf(robot)}` })).toBeVisible();
  await handing.getByRole('button', { name: 'Close' }).first().click();
  const link = links[0]?.link ?? '';
  // Also alone, as it stands in the address of the page's own questions to the server.
  keepSecret(link.split(/[/#=]/).at(-1) ?? '');
  return keepSecret(link);
}

async function join(browser: Browser, robot: Robot): Promise<Page> {
  const link = await linkFor(pageOf('administrator'), robot);
  const page = await newDevice(browser, robot);
  pages.set(robot, page);
  await page.goto(link);
  await expect(page.getByRole('heading', { name: `Welcome, ${nameOf(robot)}` })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create my account' }).click();
  if (robot !== 'student' && robot !== 'funder') await setUpTwoStep(page);
  await acceptPrivacy(page);
  return page;
}

async function openReview(page: Page): Promise<void> {
  await page.goto('/ops/queue');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Student').fill(nameOf('student'));
  await page.getByRole('button', { name: 'Show these' }).click();
  await page.getByRole('button', { name: nameOf('student') }).click();
  await expect(page.getByRole('heading', { name: 'Plot counts' })).toBeVisible();
}

async function tickAll(boxes: Locator): Promise<void> {
  await expect(boxes.first()).toBeVisible();
  for (const box of await boxes.all()) await box.click();
}

async function sendForReview(page: Page, note: string): Promise<void> {
  await page.getByRole('button', { name: 'Send for review' }).click();
  await page.getByLabel('A note for your reviewer').fill(note);
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect(page.getByRole('article').getByText('Under Review')).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await refuseRealPeople();
  await removeRobots();
  await addAdministrator();
});

test.afterEach(() => {
  expect(problems.splice(0), 'Errors in a page, or from the server').toEqual([]);
});

test.afterAll(async () => {
  await Promise.all([...pages.values()].map((page) => page.context().close()));
  await removeRobots();
  await disconnect();
});

test('a visitor sees the first page with the logo, and the policies', async ({ browser }) => {
  const page = await newDevice(browser, 'visitor');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Learn research by doing it.' })).toBeVisible();
  await expect(page.getByRole('img', { name: /RCIL/ }).first()).toBeVisible();
  await page.goto('/policies');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/studio');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.context().close();
});

test('the administrator signs in, with two steps', async ({ browser }) => {
  const page = await newDevice(browser, 'administrator');
  pages.set('administrator', page);
  await signIn(page, emailOf('administrator'), 'not the password');
  await expect(page.getByText('That email and password do not match')).toBeVisible();
  await signIn(page, emailOf('administrator'), password);
  await setUpTwoStep(page);
  await acceptPrivacy(page);
  await expectStaffHome(page);
});

test('the administrator writes a course and publishes it', async () => {
  const page = pageOf('administrator');
  await page.goto('/ops/builder');
  await expect(page.getByRole('heading', { name: 'Courses and rubrics' })).toBeVisible();
  const free = page.getByRole('button', { name: /^Write this course: / });
  await expect(page.getByText('RES 606')).toBeVisible();
  if ((await free.count()) === 0) return;
  const title = ((await free.first().getAttribute('aria-label')) ?? '').replace(/^[^:]+: /, '');
  const card = page.getByRole('listitem').filter({ has: free }).first();
  const [code = ''] = /RES \d{3}/.exec((await card.textContent()) ?? '') ?? [];
  course = { code, title };
  await free.first().click();
  await expect(page.getByRole('heading', { name: `${title}, version 1` })).toBeVisible();
  await page.getByRole('button', { name: 'Add module' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(MODULE);
  await page.getByLabel('Word target').fill('100');
  await page.getByRole('button', { name: `Add outcome to ${MODULE}` }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Ten plots');
  await page.getByLabel('What the student will be able to do').fill('Choose plots by chance');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Publish version 1' }).click();
  const publishing = page.getByRole('dialog', { name: 'Publish version 1?' });
  await publishing.getByRole('button', { name: 'Publish it' }).click();
  await expect(page.getByText('Version 1 is published', { exact: true })).toBeVisible();
});

test('the administrator invites staff, makes a class and invites a student', async () => {
  const page = pageOf('administrator');
  await page.goto('/admin/users');
  for (const [robot, role] of STAFF) await invite(page, robot, role);
  await page.getByRole('button', { name: 'New cohort' }).click();
  const making = page.getByRole('dialog', { name: 'New cohort' });
  await making.getByLabel('Name').fill(COHORT);
  await making.getByLabel('First day').fill(new Date().toISOString().slice(0, 10));
  for (const [robot, title] of [
    ['reviewer', 'reviewer'],
    ['lead', 'course lead'],
  ] as const) {
    await making.getByRole('checkbox', { name: `${nameOf(robot)}, ${title}` }).click();
  }
  await making.getByRole('button', { name: 'Save the cohort' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: COHORT })).toContainText('0 students');
  await invite(page, 'student', 'Student');
  await expect(page.getByRole('listitem').filter({ hasText: COHORT })).toContainText('1 student.');
});

test('the reviewer and the course lead join, with two steps', async ({ browser }) => {
  for (const robot of ['reviewer', 'lead'] as const) {
    await expectStaffHome(await join(browser, robot));
  }
});

test('the funder and the student join, and see their own first page', async ({ browser }) => {
  const funder = await join(browser, 'funder');
  await expect(funder.getByRole('heading', { name: 'Read their work' })).toBeVisible();
  const student = await join(browser, 'student');
  await expect(student.getByRole('heading', { level: 1, name: /, Robot/ })).toBeVisible();
});

test('nobody opens what belongs to others', async () => {
  for (const [robot, path, home] of [
    ['student', '/ops', /\/studio$/],
    ['funder', '/studio', /\/impact$/],
    ['reviewer', '/admin/users', /\/ops$/],
  ] as const) {
    await pageOf(robot).goto(path);
    await pageOf(robot).waitForURL(home);
  }
  for (const robot of ['student', 'funder', 'reviewer'] as const) {
    const answer = await pageOf(robot).request.get('/api/v1/audit-log');
    expect(answer.status(), `The audit log for the ${robot}`).toBe(403);
  }
});

test('the student opens the course on a phone and writes', async () => {
  const page = pageOf('student');
  await page.goto(`/studio/courses/${course.code.replace(' ', '-')}`);
  await page
    .getByRole('button', { name: /^Write: / })
    .first()
    .click();
  const editor = page.getByRole('textbox', { name: 'Introduction' });
  await editor.click();
  await page.keyboard.insertText('Ten quadrats by the river. '.repeat(20));
  await expect(page.getByText('Saved on this device and online')).toBeVisible();
  await page.reload();
  await expect(editor).toContainText('Ten quadrats by the river.');
});

test('the student adds a photo, a PDF and a table, and sends the table for review', async () => {
  const page = pageOf('student');
  await page.goto('/studio/evidence');
  for (const [title, file] of [
    ['River', { name: 'River.jpg', mimeType: 'image/jpeg', buffer: await photo }],
    [
      'Field plan',
      {
        name: 'Field plan.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF'),
      },
    ],
    [
      'Plot counts',
      {
        name: 'Plot counts.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('plot,species\nA-03,12'),
      },
    ],
  ] as const) {
    await page.getByLabel('Files to add').setInputFiles(file);
    const dialog = page.getByRole('dialog', { name: 'Add evidence' });
    // Every outcome at once, so that the course is finished when this is verified.
    await tickAll(dialog.getByRole('checkbox', { name: /^\d\.\d / }));
    await dialog.getByRole('button', { name: 'Add to the board' }).click();
    const card = page.getByRole('article').filter({ hasText: title });
    await expect(card.getByText('Draft')).toBeVisible();
  }
  const picture = page.getByRole('article').filter({ hasText: 'River' }).locator('img');
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Plot counts' }).click();
  await sendForReview(page, 'Is this enough?');
});

test('the reviewer asks for a change, the student makes it, and it is verified', async () => {
  const reviewer = pageOf('reviewer');
  await openReview(reviewer);
  await expect(reviewer.getByText('Is this enough?')).toBeVisible();
  await reviewer.getByRole('button', { name: 'Request revision' }).click();
  await reviewer.getByLabel(/^Note to/).fill('Add the day');
  await reviewer.getByRole('button', { name: 'Request revision' }).click();
  await expect(
    reviewer.getByText('Sent back with your note', { exact: true }).first(),
  ).toBeVisible();

  const student = pageOf('student');
  await student.goto('/studio/feedback');
  await student.getByRole('button', { name: /Plot counts/ }).click();
  await expect(student.getByText('Add the day').first()).toBeVisible();
  await student.getByRole('link', { name: 'Make the change' }).click();
  await sendForReview(student, 'The day is there now');

  await openReview(reviewer);
  await reviewer.getByLabel(/^Note to/).fill('Very clear');
  await reviewer.getByRole('heading', { name: 'Plot counts' }).click();
  await reviewer.keyboard.press('v');
  await expect(reviewer.getByText('Verified', { exact: true }).first()).toBeVisible();
});

test('a class is held live, and the class screen shows who shares', async ({ browser }) => {
  const host = pageOf('reviewer');
  await host.goto('/ops/live');
  await host.getByRole('button', { name: 'Schedule a session' }).click();
  const dialog = host.getByRole('dialog');
  await dialog.getByLabel('Title').fill(nameOf('lesson'));
  await dialog.getByRole('combobox', { name: 'Who it is for' }).click();
  await host.getByRole('option', { name: COHORT }).click();
  await dialog.getByRole('combobox', { name: 'Module' }).click();
  await host.getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Schedule it' }).click();
  await host.getByRole('button', { name: 'Add an exercise' }).click();
  await dialog.getByLabel('Title').fill('Ten plots');
  await dialog.getByLabel('What to do').fill('Write how you choose them.');
  await dialog.getByRole('button', { name: 'Add the exercise' }).click();
  await host.getByRole('button', { name: 'Start session' }).click();
  await host.getByRole('button', { name: 'Open exercise: Ten plots' }).click();

  const student = pageOf('student');
  await student.goto(new URL(host.url()).pathname.replace('/ops/', '/studio/'));
  await student.getByRole('button', { name: 'Start writing' }).click();
  await student.getByRole('textbox', { name: 'Your answer' }).fill('Draw ten numbers.');
  await student.getByRole('button', { name: 'Start sharing' }).click();
  await host.getByRole('combobox', { name: /^Show a/ }).click();
  await host.getByRole('option', { name: nameOf('student') }).click();

  await host.getByRole('button', { name: 'Get a code' }).click();
  const code = await host.getByText(/^[A-Z\d]{4}-[A-Z\d]{4}$/).textContent();
  const screen = await newDevice(browser, 'class screen');
  await screen.goto('/live');
  await screen.getByLabel('Code').fill(code ?? '');
  await screen.getByRole('button', { name: 'Open the screen' }).click();
  await expect(screen.getByText('Draw ten numbers.')).toBeVisible();
  await expect(screen.getByText(nameOf('student'))).toHaveCount(0);
  await student.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(screen.getByText('Draw ten numbers.')).toBeHidden();
  await screen.context().close();
  await host.getByRole('button', { name: 'End session' }).click();
  await dialog.getByRole('button', { name: 'End the session' }).click();
  await expect(host.getByText(/1 of 1 student joined$/)).toBeVisible();
});

test('a paper is written, approved, published, read as a PDF and taken back', async ({
  browser,
}) => {
  const student = pageOf('student');
  await student.goto('/studio/portfolio');
  await student.getByRole('button', { name: 'Promote to Complete Research Paper' }).click();
  await student.getByRole('textbox', { name: 'Title' }).fill(PAPER);
  await student.getByRole('button', { name: 'Bring it together' }).click();
  await student.getByRole('button', { name: 'Send it for approval' }).click();
  await expect(student.getByText('With your course lead')).toBeVisible();

  const lead = pageOf('lead');
  await lead.goto('/ops/publications');
  await lead.getByRole('button', { name: PAPER }).click();
  await tickAll(lead.getByRole('checkbox'));
  await lead.getByRole('button', { name: 'Approve this paper' }).click();
  await expect(lead.getByText('Approved, not public')).toBeVisible();

  await student.reload();
  await student.getByRole('button', { name: 'Choose who can read it' }).click();
  await student.getByRole('radio', { name: 'People with the link' }).check();
  await student.getByRole('button', { name: 'Publish my paper' }).click();
  await expect(student.getByText('Published', { exact: true })).toBeVisible();
  const path = await student.getByRole('link', { name: 'Open the page' }).getAttribute('href');

  const visitor = await newDevice(browser, 'visitor');
  await visitor.goto(path ?? '');
  await expect(visitor.getByRole('heading', { level: 1, name: PAPER })).toBeVisible();
  const file = visitor.waitForEvent('download', { timeout: 90_000 });
  await visitor.getByRole('button', { name: 'Download the PDF' }).click();
  expect((await file).suggestedFilename()).toBe(`${PAPER}.pdf`);

  await student.getByRole('button', { name: 'Stop sharing' }).click();
  await student.getByRole('dialog').getByRole('button', { name: 'Stop sharing' }).click();
  await expect(student.getByText('Only you can read it so far')).toBeVisible();
  expect((await visitor.reload())?.status()).toBe(404);
  await visitor.context().close();
});

test('a report reaches the funder', async () => {
  const admin = pageOf('administrator');
  await admin.goto('/ops/reports');
  await admin.getByLabel('Name').fill(REPORT);
  const today = new Date().toISOString().slice(0, 10);
  await admin.getByLabel('First day').fill(today);
  await admin.getByLabel('Last day').fill(today);
  await admin.getByRole('button', { name: 'Create the report' }).click();
  await admin.getByRole('button', { name: `Choose who can see ${REPORT}` }).click();
  await admin
    .getByRole('dialog')
    .getByRole('checkbox', { name: nameOf('funder') })
    .click();
  await admin.getByRole('button', { name: 'Done' }).click();

  const funder = pageOf('funder');
  await funder.goto('/impact');
  const file = funder.waitForEvent('download', { timeout: 90_000 });
  await funder.getByRole('button', { name: `Download the report: ${REPORT}` }).click();
  expect((await file).suggestedFilename()).toBe(`${REPORT}.pdf`);
});

test('the other pages for staff open', async () => {
  const page = pageOf('administrator');
  for (const path of [
    '/ops/cohorts',
    '/ops/analytics',
    '/ops/resources',
    '/ops/learn',
    '/ops/builder',
    '/admin/learning',
    '/admin/audit',
    '/admin/settings',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: /did not|went wrong/ })).toHaveCount(0);
  }
});

test('the administrator takes out the data of the student, and erases them', async () => {
  const admin = pageOf('administrator');
  await admin.goto('/admin/users');
  await admin.getByLabel('Find by name or email').fill(nameOf('student'));
  await admin.getByRole('button', { name: `Manage ${nameOf('student')}` }).click();
  const managing = admin.getByRole('dialog', { name: nameOf('student') });
  const saving = admin.waitForEvent('download');
  await managing.getByRole('button', { name: 'Download their data' }).click();
  await (await saving).delete();
  await managing.getByRole('button', { name: 'Erase this person' }).click();
  await managing.getByLabel('Type their email address to erase them').fill(emailOf('student'));
  await managing.getByRole('button', { name: 'Erase for good' }).click();
  await expect(
    admin.getByText('The person and their work are erased', { exact: true }),
  ).toBeVisible();
  const student = pageOf('student');
  await student.goto('/studio');
  await expect(student.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});
