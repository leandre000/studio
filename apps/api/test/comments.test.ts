import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { NotificationInbox } from '../src/notifications/notifications.controller.ts';
import type { StudentWorkbooks, WorkbookComments } from '../src/workbook/comments.controller.ts';
import type { WorkbookDetail } from '../src/workbook/workbook.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
let moduleId: string;
let workbook: WorkbookDetail;

const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (role: Role, method: 'get' | 'post' | 'patch', path: string, body?: object) => {
  const sent = request(api.server)[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
  return body ? sent.send(body) : sent;
};
const sectionId = () => workbook.sections[1]?.id ?? '';
const add = (role: Role, change: object = {}) =>
  call(role, 'post', `/workbooks/${workbook.id}/comments`, {
    sectionId: sectionId(),
    quote: 'ten plots',
    quoteBefore: 'We counted ',
    body: 'How were they picked?',
    ...change,
  });
const added = async (role: Role) => ((await add(role).expect(200)).body as { id: string }).id;
const reply = (role: Role, id: string, body: string) =>
  call(role, 'post', `/workbook-comments/${id}/replies`, { body });
const setState = (role: Role, id: string, state: string) =>
  call(role, 'patch', `/workbook-comments/${id}`, { state });
const read = async (role: Role) =>
  (await call(role, 'get', `/workbooks/${workbook.id}/comments`).expect(200))
    .body as WorkbookComments;
const students = async (role: Role) =>
  ((await call(role, 'get', '/students/workbooks').expect(200)).body as StudentWorkbooks).students;
const news = async (role: Role) =>
  (await call(role, 'get', '/notifications').expect(200)).body as NotificationInbox;
const emailsTo = async (role: Role) =>
  (await sql('SELECT 1 FROM email_outbox WHERE user_id = $1', [userIdFor(role)])).rowCount;

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of ['student', 'reviewer', 'course_lead', 'admin'] as const) {
    await sql(`INSERT INTO users (id, email, full_name) VALUES ($1, $2, $3)`, [
      userIdFor(role),
      `${role}@example.test`,
      `The ${role}`,
    ]);
    await sql('INSERT INTO user_roles VALUES ($1, $2)', [userIdFor(role), role]);
  }
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), $1, h.id, v.id
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [userIdFor('student')],
  );
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) SELECT $1, id, 'reviewer' FROM cohorts`,
    [userIdFor('reviewer')],
  );
  const { rows } = await sql<{ id: string }>(`SELECT id FROM modules WHERE title = 'In the field'`);
  moduleId = rows[0]?.id ?? '';
});
afterAll(() => api.close());

beforeEach(async () => {
  await sql('DELETE FROM notifications');
  await sql('DELETE FROM email_outbox');
  await sql('DELETE FROM comments');
  await sql('DELETE FROM workbooks');
  const made = await call('student', 'post', '/workbooks', { moduleId }).expect(200);
  const { id } = made.body as { id: string };
  workbook = (await call('student', 'get', `/workbooks/${id}`)).body as WorkbookDetail;
});

describe('[FR-WBK-009] [FR-FDB-001] comments beside the text', () => {
  it('are for staff of the cohort to begin, on words or on a whole section', async () => {
    const id = await added('reviewer');
    await add('reviewer', { quote: '', quoteBefore: '', body: 'Good start' }).expect(200);
    const { mayComment, threads } = await read('reviewer');
    expect(mayComment).toBe(true);
    expect(threads).toMatchObject([
      {
        id,
        sectionId: sectionId(),
        quote: 'ten plots',
        quoteBefore: 'We counted ',
        state: 'open',
        messages: [{ body: 'How were they picked?', mine: true, author: 'The reviewer' }],
      },
      { quote: '', messages: [{ body: 'Good start' }] },
    ]);

    // An administrator reads, and does not comment (TDB 5.3).
    expect((await read('admin')).mayComment).toBe(false);
    await add('admin').expect(403);
    await add('student').expect(403);
    // A course lead of another cohort finds nothing.
    await add('course_lead').expect(404);
    await call('course_lead', 'get', `/workbooks/${workbook.id}/comments`).expect(404);
    await call('funder', 'get', `/workbooks/${workbook.id}/comments`).expect(404);
  });

  it('need some words, and a section of this workbook', async () => {
    await add('reviewer', { body: '  ' }).expect(400);
    await add('reviewer', { quote: 'x'.repeat(1001) }).expect(400);
    await add('reviewer', { sectionId: userIdFor('student') }).expect(404);
  });

  it('[FR-FDB-003] [FR-FDB-004] are answered, dealt with and settled', async () => {
    const id = await added('reviewer');
    await reply('student', id, 'With a random number table').expect(204);
    await setState('student', id, 'resolved').expect(403);
    await setState('student', id, 'addressed').expect(204);
    const [thread] = (await read('student')).threads;
    expect(thread).toMatchObject({
      state: 'addressed',
      messages: [
        { mine: false, byStudent: false, author: 'The reviewer' },
        { mine: true, byStudent: true, body: 'With a random number table' },
      ],
    });
    expect((await students('reviewer'))[0]?.workbooks).toMatchObject([{ toCheck: 1 }]);

    await setState('reviewer', id, 'addressed').expect(403);
    await setState('reviewer', id, 'resolved').expect(204);
    // Only staff open it again.
    await setState('student', id, 'addressed').expect(204);
    expect((await read('student')).threads[0]?.state).toBe('resolved');
    await setState('reviewer', id, 'open').expect(204);
    expect((await read('student')).threads[0]?.state).toBe('open');

    await reply('course_lead', id, 'Hello').expect(404);
    await setState('admin', id, 'resolved').expect(404);
    // An answer is not a conversation of its own.
    const answer = thread?.messages[1]?.id ?? '';
    await reply('student', answer, 'Hello').expect(404);
  });

  it('[FR-NTF-001] tell the other side once, until it is read', async () => {
    const id = await added('reviewer');
    await add('reviewer', { quote: '' }).expect(200);
    const mine = await news('student');
    expect(mine).toMatchObject({
      unread: 1,
      items: [
        {
          kind: 'new_feedback',
          title: 'In the field: Methodology',
          href: `/studio/workbook/${workbook.id}?comments=${sectionId()}`,
        },
      ],
    });
    expect(await emailsTo('student')).toBe(1);

    await call('student', 'post', '/notifications/read', { sectionId: sectionId() }).expect(204);
    expect((await news('student')).unread).toBe(0);
    await reply('reviewer', id, 'And one more thing').expect(204);
    expect((await news('student')).unread).toBe(1);
    expect(await emailsTo('student')).toBe(2);

    await reply('student', id, 'With a table').expect(204);
    expect((await news('reviewer')).items).toMatchObject([
      { href: `/ops/cohorts/${workbook.id}?comments=${sectionId()}` },
    ]);
  });
});

it('[FR-WBK-009] lists the students of the cohort with their workbooks', async () => {
  for (const role of ['reviewer', 'admin'] as const) {
    const found = await students(role);
    expect(found.find(({ fullName }) => fullName === 'The student')).toMatchObject({
      courseCode: 'RES 202',
      workbooks: [{ id: workbook.id, title: 'In the field', wordCount: 0, toCheck: 0 }],
    });
  }
  expect(await students('course_lead')).toEqual([]);
  await call('student', 'get', '/students/workbooks').expect(403);
});
