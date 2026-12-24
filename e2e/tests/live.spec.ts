import type { Browser, Page } from '@playwright/test';
import { checkPage, expect, test } from './fixtures.ts';
import { isDrawn, pdfWith } from './pdf.ts';
import {
  addCohort,
  addLiveSession,
  addPerson,
  joinCourse,
  joinStaff,
  openAs,
  type Person,
} from './people.ts';

const EXERCISE = {
  title: 'Place ten quadrats without bias',
  prompt: 'Write the steps, clearly enough that another team could repeat them tomorrow.',
};

async function addHost(cohort: string): Promise<Person> {
  const host = await addPerson('reviewer', 'Claire Mukamana');
  await joinStaff(host, 'reviewer', cohort);
  return host;
}

async function addStudent(cohort: string, fullName?: string): Promise<Person> {
  const student = await addPerson('student', fullName);
  await joinCourse(student, 'RES 202', cohort);
  return student;
}

/** Somebody else, on a device of their own. */
const newDevice = async (browser: Browser): Promise<Page> => (await browser.newContext()).newPage();

const answerOn = (page: Page) => page.getByRole('textbox', { name: 'Your answer' });

async function showStudent(host: Page, fullName: string): Promise<void> {
  await host.getByRole('combobox', { name: /^Show a/ }).click();
  await host.getByRole('option', { name: fullName }).click();
}

test('[FR-LIV-002] [FR-LIV-006] [FR-LIV-009] a host plans a session, starts it and opens an exercise', async ({
  page,
}) => {
  const cohort = await addCohort();
  await addStudent(cohort);
  await openAs(page, await addHost(cohort), '/ops/live');
  await expect(page.getByText('Nothing is planned.')).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Schedule a session' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Quadrat practice');
  await dialog.getByRole('combobox', { name: 'Module' }).click();
  await page.getByRole('option', { name: /In the field/ }).click();
  await checkPage(page);
  await dialog.getByRole('button', { name: 'Schedule it' }).click();

  await expect(page.getByRole('heading', { name: 'Quadrat practice' })).toBeVisible();
  await expect(page.getByText('1 student can join once you start.')).toBeVisible();
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await dialog.getByLabel('Title').fill(EXERCISE.title);
  await dialog.getByLabel('What to do').fill(EXERCISE.prompt);
  await dialog.getByLabel('Minutes').fill('ten');
  await dialog.getByRole('button', { name: 'Add the exercise' }).click();
  await expect(dialog.getByText('Type a whole number, or leave this empty')).toBeVisible();
  await dialog.getByLabel('Minutes').fill('10');
  await dialog.getByRole('button', { name: 'Add the exercise' }).click();
  await expect(page.getByText('Not opened yet')).toBeVisible();
  await checkPage(page);

  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByText('Live, 0 students here')).toBeVisible();
  await page.getByRole('button', { name: `Open exercise: ${EXERCISE.title}` }).click();
  await expect(page.getByText('Exercise open now')).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'End session' }).click();
  await dialog.getByRole('button', { name: 'End the session' }).click();
  await expect(page.getByText(/^Held on .+, 0 of 1 student joined$/)).toBeVisible();
  await checkPage(page);
});

test('[J18] [FR-LIV-003] [FR-LIV-005] the class screen shows a student only while they share', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const host = await addHost(cohort);
  const id = await addLiveSession(host, cohort, EXERCISE);
  await openAs(page, await addStudent(cohort, 'Aline Uwase'), `/studio/live/${id}`);
  await page.getByRole('button', { name: 'Start writing' }).click();
  await answerOn(page).fill('Draw ten numbers.');
  await expect(page.getByText(/^Your host can then put/)).toContainText('as Participant 1');

  const hostPage = await newDevice(browser);
  await openAs(hostPage, host, `/ops/live/${id}`);
  await expect(hostPage.getByText('Nobody shares yet. Students decide.')).toBeVisible();
  await page.getByRole('button', { name: 'Start sharing' }).click();
  await expect(page.getByText(/^You share\./)).toBeVisible();
  await showStudent(hostPage, 'Aline Uwase');
  await expect(hostPage.getByText('Aline Uwase has not agreed to show a name.')).toBeVisible();
  await expect(page.getByText('You are being shown on the class screen.')).toBeVisible();

  const screen = await newDevice(browser);
  await openAs(screen, host, `/live/${id}/projection`);
  await expect(screen.getByText('Participant 1 is sharing')).toBeVisible();
  await expect(screen.getByText('Draw ten numbers.')).toBeVisible();
  await expect(screen.getByText('Aline')).toHaveCount(0);
  await answerOn(page).press('End');
  await answerOn(page).pressSequentially(' Walk the tape.');
  await expect(screen.getByText('Walk the tape.')).toBeVisible({ timeout: 2_000 });
  await checkPage(page);

  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(screen.getByText('Walk the tape.')).toBeHidden({ timeout: 2_000 });
  await answerOn(page).pressSequentially(' Only for me.');
  await expect(page.getByText('Saved on this device and online')).toBeVisible();
  await expect(screen.getByText('is sharing')).toBeHidden();
  await Promise.all([hostPage.context().close(), screen.context().close()]);
});

test('[FR-LIV-004] [FR-LIV-008] a first name shows only with a yes, and the host sees who is done', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const host = await addHost(cohort);
  const id = await addLiveSession(host, cohort, EXERCISE);
  await openAs(page, await addStudent(cohort, 'Diane Keza'), `/studio/live/${id}`);
  await page.getByRole('button', { name: 'Start writing' }).click();
  await answerOn(page).fill('Toss a coin.');
  await checkPage(page);
  await page.getByRole('checkbox', { name: 'Show my first name' }).click();
  await page.getByRole('button', { name: 'Start sharing' }).click();
  await page.getByRole('button', { name: 'I am done' }).click();
  await expect(page.getByRole('button', { name: /^Done/ })).toHaveAttribute('aria-pressed', 'true');

  const hostPage = await newDevice(browser);
  await openAs(hostPage, host, `/ops/live/${id}`);
  await expect(hostPage.getByText('1 done')).toBeVisible();
  await showStudent(hostPage, 'Diane Keza');
  const screen = await newDevice(browser);
  await openAs(screen, host, `/live/${id}/projection`);
  await expect(screen.getByText('Diane is sharing')).toBeVisible();
  await expect(screen.getByText('Toss a coin.')).toBeVisible();
  await expect(screen.getByText('Keza')).toHaveCount(0);
  await Promise.all([checkPage(screen), checkPage(hostPage)]);
  await hostPage.getByRole('button', { name: 'Show how far the class is' }).click();
  await expect(screen.getByText('1 done')).toBeVisible();
  await expect(screen.getByText('Diane')).toHaveCount(0);
  await checkPage(screen);
  await hostPage.getByRole('button', { name: 'Blank the screen' }).click();
  await expect(screen.getByText('1 done')).toBeHidden();
  await Promise.all([hostPage.context().close(), screen.context().close()]);
});

test('[FR-LIV-010] [NFR-REL-006] writing goes on and is saved while the live part fails', async ({
  page,
}) => {
  const cohort = await addCohort();
  const id = await addLiveSession(await addHost(cohort), cohort, EXERCISE);
  await openAs(page, await addStudent(cohort), `/studio/live/${id}`);
  await page.getByRole('button', { name: 'Start writing' }).click();
  await answerOn(page).fill('Toss a coin.');
  await page.route(`**/api/v1/live/sessions/${id}**`, (route) => route.abort());
  const saved = page.waitForResponse(
    (answer) =>
      answer.url().includes('/sections/') &&
      Boolean(answer.request().postData()?.includes('Then walk')),
  );
  await answerOn(page).fill('Toss a coin. Then walk ten steps.');
  expect((await saved).status()).toBe(200);
  await checkPage(page);
});

test('[J19] [FR-LIV-012] a code opens the class screen without signing in, until the host takes it back', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const host = await addHost(cohort);
  const id = await addLiveSession(host, cohort);
  await openAs(page, host, `/ops/live/${id}`);
  await page.getByRole('button', { name: 'Get a code' }).click();
  const code = await page.getByText(/^[A-Z\d]{4}-[A-Z\d]{4}$/).textContent();

  const screen = await newDevice(browser);
  await screen.goto('/live');
  await screen.getByLabel('Code').fill('WRNG-WRNG');
  await screen.getByRole('button', { name: 'Open the screen' }).click();
  await expect(screen.getByText(/This code does not work/)).toBeVisible();
  await checkPage(screen);
  await screen.getByLabel('Code').fill(code?.toLowerCase() ?? '');
  await screen.getByRole('button', { name: 'Open the screen' }).click();
  await expect(screen.getByRole('heading', { name: 'Quadrat practice' })).toBeVisible();
  await checkPage(screen);
  await expect(page.getByText('1 screen connected')).toBeVisible();
  await page.getByRole('button', { name: 'Turn all screens off' }).click();
  await expect(screen.getByRole('heading', { name: 'This screen is off' })).toBeVisible();
  await checkPage(screen);
  await screen.context().close();
});

test('[FR-SLS-009] staff train together, and no student hears of it', async ({ page, browser }) => {
  const cohort = await addCohort();
  const title = `Kind feedback ${crypto.randomUUID().slice(0, 8)}`;
  await openAs(page, await addHost(cohort), '/ops/live');
  await page.getByRole('button', { name: 'Schedule a session' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill(title);
  await dialog.getByRole('combobox', { name: 'Who it is for' }).click();
  await page.getByRole('option', { name: 'Staff only' }).click();
  await expect(dialog.getByRole('combobox', { name: 'Module' })).toHaveCount(0);
  await checkPage(page);
  await dialog.getByRole('button', { name: 'Schedule it' }).click();
  await expect(page.getByText('All staff can join once you start.')).toBeVisible();
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await dialog.getByLabel('Title').fill('Say it kindly');
  await dialog.getByLabel('What to do').fill('Write one comment that helps.');
  await dialog.getByRole('button', { name: 'Add the exercise' }).click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await page.getByRole('button', { name: 'Open exercise: Say it kindly' }).click();

  const colleague = await newDevice(browser);
  await openAs(colleague, await addPerson('course_lead', 'Jean Habimana'), '/ops/learn');
  await colleague.getByRole('link', { name: `Join: ${title}` }).click();
  await colleague.getByRole('button', { name: 'I am done' }).click();
  await expect(colleague.getByRole('button', { name: /^Done/ })).toBeVisible();
  await checkPage(colleague);
  await expect(page.getByText('Live, 1 colleague here')).toBeVisible();
  await expect(page.getByText('Jean Habimana')).toBeVisible();
  await page.getByRole('button', { name: 'Show how far the class is' }).click();
  await checkPage(page);

  const student = await newDevice(browser);
  await openAs(student, await addStudent(cohort), '/studio/live');
  await expect(student.getByText(/^No class is live now/)).toBeVisible();
  await expect(student.getByText(title)).toHaveCount(0);
  await page.getByRole('button', { name: 'End session' }).click();
  await dialog.getByRole('button', { name: 'End the session' }).click();
  await expect(page.getByText(/^Held on .+, 1 colleague joined$/)).toBeVisible();
  await Promise.all([colleague, student].map((one) => one.context().close()));
});

test('[FR-LIV-011] two rooms follow one session, each with a code of its own', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const host = await addHost(cohort);
  const id = await addLiveSession(host, cohort, EXERCISE);
  await openAs(page, host, `/ops/live/${id}`);
  await page.getByRole('button', { name: 'Show how far the class is' }).click();
  const screens = [];
  for (const connected of ['1 screen connected', '2 screens connected']) {
    await page.getByRole('button', { name: 'Get a code' }).click();
    const code = await page.getByText(/^[A-Z\d]{4}-[A-Z\d]{4}$/).textContent();
    const screen = await newDevice(browser);
    await screen.goto('/live');
    await screen.getByLabel('Code').fill(code ?? '');
    await screen.getByRole('button', { name: 'Open the screen' }).click();
    await expect(screen.getByText(EXERCISE.title)).toBeVisible();
    await expect(page.getByText(connected)).toBeVisible();
    screens.push(screen);
  }
  await page.getByRole('button', { name: 'Blank the screen' }).click();
  for (const screen of screens) {
    await expect(screen.getByText(EXERCISE.title)).toBeHidden();
    await screen.context().close();
  }
});

test('[FR-LIV-001] [FR-LIV-007] students follow the slides of the host, or browse on their own', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const host = await addHost(cohort);
  const id = await addLiveSession(host, cohort);
  const title = `Quadrats ${crypto.randomUUID().slice(0, 8)}`;
  await openAs(page, host, '/ops/resources');
  await page.getByRole('button', { name: 'Add a file' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('The file').setInputFiles({
    name: `${title}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfWith(['Drop the frame', 'Count every plant']),
  });
  await dialog.getByLabel('Course').click();
  await page.getByRole('option', { name: /^RES 202/ }).click();
  await dialog.getByLabel('Module').click();
  await page.getByRole('option', { name: '1. In the field' }).click();
  await dialog.getByRole('button', { name: 'Add the file' }).click();
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row.getByText('Students can open it')).toBeVisible();
  await page.goto(`/ops/live/${id}`);
  await page.getByRole('button', { name: 'Change the files' }).click();
  await dialog.getByRole('checkbox', { name: title }).click();
  await dialog.getByRole('button', { name: 'Save the changes' }).click();
  await page.getByRole('combobox', { name: 'File' }).click();
  await page.getByRole('option', { name: title }).click();
  await page.getByRole('button', { name: 'Show the slides' }).click();
  await page.getByRole('button', { name: 'Presentation' }).click();

  const studentPage = await newDevice(browser);
  await openAs(studentPage, await addStudent(cohort), `/studio/live/${id}`);
  await expect(studentPage.getByText('Drop the frame')).toBeAttached();
  await page.getByRole('button', { name: 'Next slide' }).click();
  await expect(studentPage.getByText('Count every plant')).toBeAttached();
  await expect.poll(() => isDrawn(studentPage)).toBe(true);
  await studentPage.getByRole('button', { name: 'Browse on my own' }).click();
  await studentPage.getByRole('button', { name: 'Previous slide' }).click();
  await expect(studentPage.getByText('Your host is on slide 2.')).toBeVisible();
  await Promise.all([checkPage(page), checkPage(studentPage)]);
  await studentPage.getByRole('button', { name: 'Back to the host’s slide' }).click();
  await expect(studentPage.getByText('You follow your host.')).toBeVisible();

  await openAs(studentPage, host, `/live/${id}/projection`);
  await expect(studentPage.getByText('Count every plant')).toBeAttached();
  await expect.poll(() => isDrawn(studentPage)).toBe(true);
  await studentPage.context().close();
});

test('[FR-LIV-002] a class that starts is on every page of its students, and of nobody else', async ({
  page,
  browser,
}) => {
  const cohort = await addCohort();
  const id = await addLiveSession(await addHost(cohort), cohort);
  await openAs(page, await addStudent(cohort), '/studio/journey');
  const bar = page.getByRole('region', { name: 'Live now' });
  await expect(bar.getByText('Quadrat practice is live')).toBeVisible();
  await checkPage(page);
  await bar.getByRole('button', { name: 'Not now' }).click();
  await expect(bar).toBeHidden();
  await page.goto('/studio/live');
  await expect(page.getByRole('heading', { name: 'Quadrat practice' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('link', { name: 'Join live session' }).click();
  await expect(page.getByText(/^You are in\./)).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('heading', { name: 'Live sessions' })).toBeVisible();

  const other = await newDevice(browser);
  await openAs(other, await addStudent(await addCohort()), '/studio/live');
  await expect(other.getByText(/^No class is live now/)).toBeVisible();
  await other.goto(`/studio/live/${id}`);
  await expect(other.getByRole('button', { name: 'Try again' })).toBeVisible();
  await other.context().close();
});
