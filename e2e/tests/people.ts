import { setTimeout } from 'node:timers/promises';
import { expect, type Page } from '@playwright/test';
import { generate } from 'otplib';
import { Pool } from 'pg';
import { countWords, PRIVACY_NOTICE_VERSION, type CourseCode, type Role } from '@studio/shared';
import { hashPassword } from '../../apps/api/src/identity/passwords.ts';
import { newToken, SESSION_COOKIE } from '../../apps/api/src/identity/tokens.ts';
import { safeHtml } from '../../apps/api/src/workbook/safe-html.ts';
import { SecretBox } from '../../apps/api/src/secret-box.ts';
import { APP_ORIGIN, ENCRYPTION_KEY } from '../settings.ts';

export const PASSWORD = 'ten quadrats by the river';

const database = new Pool({ connectionString: process.env['DATABASE_URL_E2E_ADMIN'], max: 1 });
const box = new SecretBox([['e2e', ENCRYPTION_KEY]]);

export interface Person {
  id: string;
  email: string;
  fullName: string;
}

const newPerson = (fullName: string): Person => {
  const id = crypto.randomUUID();
  return { id, fullName, email: `${id}@example.test` };
};

/** Someone who already has an account. */
export async function addPerson(role: Role, fullName = 'Aline Uwase'): Promise<Person> {
  const person = newPerson(fullName);
  await database.query(
    `INSERT INTO users (id, email, full_name, password_hash, status) VALUES ($1, $2, $3, $4, 'active')`,
    [person.id, person.email, person.fullName, await hashPassword(PASSWORD)],
  );
  await database.query('INSERT INTO user_roles VALUES ($1, $2)', [person.id, role]);
  return person;
}

const DEMO_COHORT = 'Demo cohort';

/** For tests that everybody else in the demo cohort would notice. Returns its name. */
export async function addCohort(): Promise<string> {
  const name = `Class ${crypto.randomUUID().slice(0, 8)}`;
  await database.query(
    `INSERT INTO cohorts (id, name, starts_on) VALUES (gen_random_uuid(), $1, '2027-01-11')`,
    [name],
  );
  return name;
}

/** Puts a student in a cohort, on one of the demo courses. */
export async function joinCourse(
  person: Person,
  code: CourseCode,
  cohort = DEMO_COHORT,
): Promise<void> {
  await database.query(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), $1, h.id, v.id
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE h.name = $3 AND c.code = $2`,
    [person.id, code, cohort],
  );
}

/** Gives a member of staff a cohort. */
export async function joinStaff(
  person: Person,
  role: 'reviewer' | 'course_lead',
  cohort = DEMO_COHORT,
): Promise<void> {
  await database.query(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role)
     SELECT $1, id, $2 FROM cohorts WHERE name = $3`,
    [person.id, role, cohort],
  );
}

/** Verifies all of a student's evidence at once, for tests that are not about reviewing. */
export async function decideOn(person: Person, status: 'verified'): Promise<void> {
  await database.query(
    'UPDATE artifacts SET status = $2, verified_version = current_version WHERE owner_id = $1',
    [person.id, status],
  );
}

/** Evidence for one outcome of the only course somebody has joined, as if it was reviewed. */
export async function addEvidence(
  person: Person,
  outcomeCode: string,
  status: 'verified' | 'under_review' | 'revision_needed',
): Promise<void> {
  await database.query(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, verified_version)
       SELECT gen_random_uuid(), $1, id, 'Plot counts', $3,
              CASE WHEN $3 = 'verified' THEN 1 END
         FROM enrollments WHERE user_id = $1 RETURNING id, enrollment_id)
     INSERT INTO evidence_links
     SELECT made.id, o.id FROM made JOIN enrollments e ON e.id = made.enrollment_id
       JOIN modules m ON m.course_version_id = e.course_version_id
       JOIN outcomes o ON o.module_id = m.id WHERE o.code = $2`,
    [person.id, outcomeCode, status],
  );
}

/** A draft with its file, for one outcome of the only course somebody has joined. */
export async function addDraft(person: Person, title: string): Promise<void> {
  await database.query(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       SELECT gen_random_uuid(), $1, id, $2, 'draft' FROM enrollments WHERE user_id = $1
       RETURNING id, enrollment_id),
     files AS (
       INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                      storage_key, state, sha256)
       SELECT id, id, 1, 'counts.csv', 'csv', 1, 'test/' || id, 'ready', '' FROM made)
     INSERT INTO evidence_links
     SELECT made.id, o.id FROM made JOIN enrollments e ON e.id = made.enrollment_id
       JOIN modules m ON m.course_version_id = e.course_version_id
       JOIN outcomes o ON o.module_id = m.id WHERE o.code = '1.1'`,
    [person.id, title],
  );
}

/** Puts what somebody has under review in the queue. */
export async function queueEvidence(person: Person): Promise<void> {
  await database.query(
    `WITH files AS (
       INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                      storage_key, state, sha256)
       SELECT gen_random_uuid(), id, 1, 'counts.csv', 'csv', 1, 'test/' || id, 'ready', ''
         FROM artifacts WHERE owner_id = $1 AND status = 'under_review')
     INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, note)
     SELECT gen_random_uuid(), enrollment_id, id, 1, ''
       FROM artifacts WHERE owner_id = $1 AND status = 'under_review'`,
    [person.id],
  );
}

/** A workbook for one module of the only course somebody has joined, with one section. */
export async function addWorkbook(person: Person, module: string, text: string): Promise<string> {
  const { rows } = await database.query<{ id: string }>(
    `WITH made AS (
       INSERT INTO workbooks (id, enrollment_id, module_id, owner_id)
       SELECT gen_random_uuid(), e.id, m.id, $1
         FROM enrollments e JOIN modules m ON m.course_version_id = e.course_version_id
        WHERE e.user_id = $1 AND m.title = $2 RETURNING id)
     INSERT INTO workbook_sections (id, workbook_id, position, title, content_md, content_html_clean, word_count)
     SELECT gen_random_uuid(), id, 1, 'Introduction', $3, $4, $5 FROM made RETURNING id`,
    [person.id, module, text, safeHtml(text), countWords(text)],
  );
  const [row] = rows;
  if (!row) throw new Error(`No module is called ${module}`);
  return row.id;
}

/** A live session that has started, for the module "In the field". Returns its id. */
export async function addLiveSession(
  host: Person,
  cohort: string,
  exercise?: { title: string; prompt: string },
): Promise<string> {
  const { rows } = await database.query<{ id: string }>(
    `INSERT INTO live_sessions (id, cohort_id, module_id, host_id, title, status, starts_at, started_at)
     SELECT gen_random_uuid(), h.id, m.id, $1, 'Quadrat practice', 'live', now(), now()
       FROM cohorts h, modules m WHERE h.name = $2 AND m.title = 'In the field' RETURNING id`,
    [host.id, cohort],
  );
  const [row] = rows;
  if (!row) throw new Error(`No cohort is called ${cohort}`);
  if (exercise) {
    await database.query(
      `INSERT INTO exercises (id, session_id, title, prompt, opened_at)
       VALUES (gen_random_uuid(), $1, $2, $3, now())`,
      [row.id, exercise.title, exercise.prompt],
    );
  }
  return row.id;
}

/** A comment beside a section, and the news of it. */
export async function commentOn(
  sectionId: string,
  student: Person,
  from: Person,
  comment: { quote: string; quoteBefore: string; body: string },
): Promise<void> {
  await database.query(
    `INSERT INTO comments (id, section_id, author_id, quote, quote_before, body)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)`,
    [sectionId, from.id, comment.quote, comment.quoteBefore, comment.body],
  );
  await database.query(
    `INSERT INTO notifications (id, user_id, kind, section_id)
     VALUES (gen_random_uuid(), $1, 'new_feedback', $2)`,
    [student.id, sectionId],
  );
}

/** What somebody is told about each piece of their evidence, as if that person had written. */
export async function tellAboutEvidence(person: Person, from: Person, body: string): Promise<void> {
  await database.query(
    `WITH said AS (
       INSERT INTO comments (id, artifact_id, author_id, body)
       SELECT gen_random_uuid(), id, $2, $3 FROM artifacts WHERE owner_id = $1
       RETURNING artifact_id)
     INSERT INTO notifications (id, user_id, kind, artifact_id)
     SELECT gen_random_uuid(), $1, 'new_feedback', artifact_id FROM said`,
    [person.id, from.id, body],
  );
}

/** One file, which a reviewer has looked at and sent back with a request. */
export async function addEvidenceToChange(
  person: Person,
  from: Person,
  request: string,
): Promise<void> {
  await addEvidence(person, '2.1', 'revision_needed');
  await database.query(
    `INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                    storage_key, state, sha256)
     SELECT gen_random_uuid(), id, 1, 'counts.csv', 'csv', 1, 'test/' || id, 'ready', ''
       FROM artifacts WHERE owner_id = $1`,
    [person.id],
  );
  await database.query(
    `INSERT INTO comments (id, artifact_id, author_id, kind, body)
     SELECT gen_random_uuid(), id, $2, 'revision_prompt', $3 FROM artifacts WHERE owner_id = $1`,
    [person.id, from.id, request],
  );
}

/** The link in the newest email queued for an address, as nothing is really sent. */
export async function newestLinkFor(email: string): Promise<string> {
  const { rows } = await database.query<{ id: string; payload_enc: Buffer }>(
    `SELECT o.id, payload_enc FROM email_outbox o JOIN users u ON u.id = user_id
     WHERE u.email = $1 ORDER BY o.created_at DESC LIMIT 1`,
    [email],
  );
  const [row] = rows;
  if (!row) throw new Error(`Nothing was queued for ${email}`);
  return (JSON.parse(box.open(row.payload_enc, row.id)) as { link: string }).link;
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/**
 * Opens a page as somebody who has signed in before, with the second step and the privacy notice
 * behind them. Tests in accounts.spec.ts go through all of that, so the others need not.
 */
export async function openAs(page: Page, person: Person, path: string): Promise<void> {
  const { token, hash } = newToken();
  await database.query(
    `INSERT INTO consents (id, user_id, kind, document_version)
     VALUES (gen_random_uuid(), $1, 'privacy_notice', $2) ON CONFLICT DO NOTHING`,
    [person.id, PRIVACY_NOTICE_VERSION],
  );
  await database.query(
    `UPDATE users SET mfa_enabled = true, mfa_secret_enc = ''
      WHERE id = $1 AND EXISTS (SELECT FROM user_roles WHERE user_id = $1 AND role <> 'student')`,
    [person.id],
  );
  await database.query(
    `INSERT INTO sessions (id, user_id, token_hash, csrf_secret, mfa_at, expires_at)
     VALUES (gen_random_uuid(), $1, $2, $3, now(), now() + interval '1 hour')`,
    [person.id, hash, newToken().hash],
  );
  await page
    .context()
    .addCookies([
      { name: SESSION_COOKIE, value: token, url: APP_ORIGIN, httpOnly: true, sameSite: 'Lax' },
    ]);
  await page.goto(path);
}

/** What an authenticator app shows. Each code works once, so later ones need a later step. */
export async function codeFor(secret: string, step = 0): Promise<string> {
  // An earlier code stops working at the end of this step, so leave time to type it.
  const left = 30_000 - (Date.now() % 30_000);
  if (step < 0 && left < 5_000) await setTimeout(left + 10);
  return generate({ secret, epoch: Math.floor(Date.now() / 1000) + step * 30 });
}

/** From the set-up screen to saved recovery codes. */
export async function setUpTwoStep(page: Page): Promise<{ secret: string; codes: string[] }> {
  await expect(page.getByRole('heading', { name: 'Add two-step sign-in' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Square to scan/ })).toBeInViewport();
  const shown = await page.locator('[data-key]').textContent();
  const secret = (shown ?? '').replaceAll(' ', '');
  await page.getByLabel('6-digit code').fill(await codeFor(secret, -1));
  await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
  const codes = await page.getByRole('listitem').allTextContents();
  await page.getByRole('button', { name: 'I have saved them, continue' }).click();
  return { secret, codes };
}

export async function acceptPrivacy(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Your work stays yours' })).toBeVisible();
  await page.getByRole('button', { name: /^Accept and/ }).click();
  // The app moves on by itself, which would cut off a page the test opens meanwhile.
  await page.waitForURL((url) => url.pathname !== '/privacy');
}

export const expectStudentHome = (page: Page, person: Person) =>
  expect(page.getByRole('heading', { name: `Murakaza neza, ${person.fullName}` })).toBeVisible();

/** An administrator sees every cohort, so what is here depends on what other tests have added. */
export const expectStaffHome = (page: Page) =>
  expect(page.getByRole('heading', { name: /^(No cohort yet|Cohort health)$/ })).toBeVisible();

/** On a phone, most pages for staff are behind "More". */
export async function openMore(page: Page): Promise<void> {
  const more = page.getByRole('link', { name: 'More', exact: true });
  if (await more.isVisible()) {
    await more.click();
    await page.waitForURL('**/more');
  }
}

/** The same page is behind the name in the rail and "You" on a student's phone. */
export async function openSettings(page: Page): Promise<void> {
  await openMore(page);
  await page.getByRole('link', { name: /^You$|^Your settings|your settings$/ }).click();
  await expect(page.getByRole('heading', { name: 'You', exact: true })).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await openSettings(page);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
}

/** Invites someone as an administrator would, and returns them with their link. */
export async function invite(admin: Page, fullName: string): Promise<Person & { link: string }> {
  const person = newPerson(fullName);
  const session = await admin.request.get('/api/v1/auth/session');
  const { csrfToken } = (await session.json()) as { csrfToken: string };
  const answer = await admin.request.post('/api/v1/users', {
    headers: { Origin: APP_ORIGIN, 'X-CSRF-Token': csrfToken },
    data: { email: person.email, fullName, roles: ['student'] },
  });
  expect(answer.ok()).toBe(true);
  return { ...person, link: await newestLinkFor(person.email) };
}

/** Every outcome of the only course somebody has joined, verified by this person. */
export async function finishCourse(person: Person, reviewer: Person): Promise<void> {
  await database.query(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, verified_version)
       SELECT gen_random_uuid(), $1, id, 'Plot counts', 'verified', 1
         FROM enrollments WHERE user_id = $1 RETURNING id, enrollment_id),
     files AS (
       INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                      storage_key, state, sha256)
       SELECT id, id, 1, 'counts.csv', 'csv', 1, 'test/' || id, 'ready', '' FROM made),
     reviews AS (
       INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, submitted_at,
                                 first_response_at, decided_at, decided_by, decision, note)
       SELECT id, enrollment_id, id, 1, now(), now(), now(), $2, 'verified', '' FROM made)
     INSERT INTO evidence_links
     SELECT made.id, o.id FROM made JOIN enrollments e ON e.id = made.enrollment_id
       JOIN modules m ON m.course_version_id = e.course_version_id
       JOIN outcomes o ON o.module_id = m.id`,
    [person.id, reviewer.id],
  );
}
