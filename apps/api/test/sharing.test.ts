import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EvidenceList } from '../src/evidence/evidence.controller.ts';
import type { StudentProfile } from '../src/insight/insight.controller.ts';
import type { NotificationInbox } from '../src/notifications/notifications.controller.ts';
import type { Feedback } from '../src/review/feedback.controller.ts';
import type { OpenPeerDraft, PeerDraft } from '../src/review/peers.controller.ts';
import type { AssignedSection, WorkbookDetail } from '../src/workbook/workbook.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

const DRAFT = '019b0000-0000-7000-8000-000000000101';
const WORKBOOK = '019b0000-0000-7000-8000-000000000201';
const [INTRODUCTION, METHODS] = [
  '019b0000-0000-7000-8000-000000000301',
  '019b0000-0000-7000-8000-000000000302',
];
/** The student whose work it is. The signed-in student is their classmate. */
const DIANE = '019b0000-0000-7000-8000-000000000401';

let api: TestApi;

const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (
  role: Role,
  method: 'get' | 'post' | 'patch' | 'put',
  path: string,
  body?: object,
) => {
  const sent = request(api.server)[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
  return body ? sent.send(body) : sent;
};
const read = async <T>(role: Role, path: string): Promise<T> =>
  (await call(role, 'get', path).expect(200)).body as T;
const give = (role: Role, reviewerId: string | null, section = METHODS) =>
  call(role, 'put', `/workbooks/${WORKBOOK}/sections/${section}/reviewer`, { reviewerId });
const open = (role: Role, enabled: boolean) =>
  call(role, 'patch', `/artifacts/${DRAFT}/peer-review`, { enabled });
const answer = (role: Role, change: object = {}) =>
  call(role, 'post', `/peer-drafts/${DRAFT}/feedback`, {
    works: 'The map is clear',
    change: 'Name the units',
    question: '',
    ...change,
  });

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  const people = [
    ...(['student', 'reviewer', 'course_lead', 'admin'] as const).map(
      (role) => [userIdFor(role), role] as const,
    ),
    [DIANE, 'student'] as const,
  ];
  for (const [id, role] of people) {
    await sql(`INSERT INTO users (id, email, full_name, status) VALUES ($1, $2, $3, 'active')`, [
      id,
      `${id}@example.test`,
      id === DIANE ? 'Diane Keza' : `The ${role}`,
    ]);
    await sql('INSERT INTO user_roles VALUES ($1, $2)', [id, role]);
  }
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT u, u, h.id, v.id
       FROM unnest($1::uuid[]) u, cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [[DIANE, userIdFor('student')]],
  );
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) SELECT $1, id, 'course_lead' FROM cohorts`,
    [userIdFor('course_lead')],
  );
  await sql(
    `INSERT INTO workbooks (id, enrollment_id, module_id, owner_id)
     SELECT $1, $2, id, $2 FROM modules WHERE title = 'In the field'`,
    [WORKBOOK, DIANE],
  );
  await sql(
    `INSERT INTO workbook_sections (id, workbook_id, position, title, content_md, word_count)
     VALUES ($1, $3, 1, 'Introduction', 'Why we went', 3), ($2, $3, 2, 'Methods', 'Ten plots', 2)`,
    [INTRODUCTION, METHODS, WORKBOOK],
  );
  await sql(
    `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
     VALUES ($1, $2, $2, 'Plot map', 'draft')`,
    [DRAFT, DIANE],
  );
  await sql(
    `INSERT INTO artifact_versions
       (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
     VALUES ($1, $1, 1, 'map.pdf', 'pdf', 1, 'files/map', 'ready', '')`,
    [DRAFT],
  );
  await sql(`INSERT INTO evidence_links SELECT $1, id FROM outcomes WHERE code = '1.1'`, [DRAFT]);
});
afterAll(() => api.close());

describe('[FR-WBK-009] one section for somebody outside the cohort', () => {
  it('is given and taken back by the course lead', async () => {
    const path = `/workbooks/${WORKBOOK}`;
    await call('reviewer', 'get', path).expect(404);
    await give('reviewer', userIdFor('reviewer')).expect(403);
    await give('course_lead', DIANE).expect(404);
    await give('course_lead', userIdFor('reviewer')).expect(204);
    const forLead = await read<WorkbookDetail>('course_lead', path);
    expect(forLead).toMatchObject({
      mayAssign: true,
      sections: [{ reviewer: null }, { reviewer: { fullName: 'The reviewer' } }],
    });

    const seen = await read<WorkbookDetail>('reviewer', path);
    expect(seen).toMatchObject({ student: 'Diane Keza', mayAssign: false, wordCount: 2 });
    expect(seen.sections).toMatchObject([{ title: 'Methods', reviewer: null }]);
    const { sections } = await read<{ sections: AssignedSection[] }>(
      'reviewer',
      '/workbook-sections/assigned',
    );
    expect(sections).toMatchObject([{ id: METHODS, student: 'Diane Keza', title: 'Methods' }]);
    const { items } = await read<NotificationInbox>('reviewer', '/notifications');
    expect(items).toMatchObject([
      { kind: 'review_assigned', href: `/ops/cohorts/${WORKBOOK}?comments=${METHODS}` },
    ]);
    // The student is not one of theirs.
    await call('reviewer', 'get', `/students/${DIANE}`).expect(404);

    const comment = { quote: '', quoteBefore: '', body: 'Why ten?' };
    await call('reviewer', 'post', `${path}/comments`, { ...comment, sectionId: METHODS }).expect(
      200,
    );
    await call('reviewer', 'post', `${path}/comments`, {
      ...comment,
      sectionId: INTRODUCTION,
    }).expect(404);

    await give('course_lead', null).expect(204);
    await call('reviewer', 'get', path).expect(404);
    const { rowCount } = await sql(
      `SELECT 1 FROM audit_log WHERE action = 'workbook.section_assigned'`,
    );
    expect(rowCount).toBe(2);
  });
});

describe('[J26] [FR-FDB-005] feedback from classmates', () => {
  const drafts = async () =>
    (await read<{ drafts: PeerDraft[] }>('student', '/peer-drafts')).drafts;

  it('starts once the course lead allows it, and ends when that is turned off', async () => {
    expect(await drafts()).toEqual([]);
    await call('student', 'get', `/peer-drafts/${DRAFT}`).expect(404);
    await call('student', 'get', `/artifacts/${DRAFT}`).expect(404);
    await answer('student').expect(404);

    await open('reviewer', true).expect(403);
    await open('student', true).expect(403);
    await open('course_lead', true).expect(204);
    const profile = await read<StudentProfile>('course_lead', `/students/${DIANE}`);
    expect(profile).toMatchObject({
      mayOpenDrafts: true,
      drafts: [{ id: DRAFT, isOpenToClassmates: true }],
    });
    // Something staff said about it is not for classmates.
    await call('course_lead', 'post', '/comments', { artifactId: DRAFT, body: 'Hurry' }).expect(
      204,
    );

    expect(await drafts()).toEqual([
      {
        id: DRAFT,
        title: 'Plot map',
        courseCode: 'RES 202',
        student: 'Diane Keza',
        answered: false,
      },
    ]);
    const draft = await read<OpenPeerDraft>('student', `/peer-drafts/${DRAFT}`);
    expect(draft).toMatchObject({ messages: [], artifact: { mine: false, title: 'Plot map' } });
    // It is not on their own board, and they cannot answer as staff do.
    expect((await read<EvidenceList>('student', '/artifacts')).artifacts).toEqual([]);
    await call('student', 'post', '/comments', { artifactId: DRAFT, body: 'Hello' }).expect(404);

    await answer('student', { works: ' ' }).expect(400);
    await answer('student', { question: 'Which scale?' }).expect(204);
    const [mine] = (await read<OpenPeerDraft>('student', `/peer-drafts/${DRAFT}`)).messages;
    expect(mine).toMatchObject({ mine: true, kind: 'peer_feedback' });
    expect(mine?.body).toContain('A question: Which scale?');
    expect(await drafts()).toMatchObject([{ answered: true }]);
    const { rows } = await sql('SELECT status FROM artifacts');
    expect(rows).toEqual([{ status: 'peer_reviewed' }]);

    await open('course_lead', false).expect(204);
    await answer('student').expect(404);
    await call('student', 'get', `/artifacts/${DRAFT}`).expect(404);
    expect(await drafts()).toEqual([]);
  });

  it('reaches the writer with a name, and ends with sending it for review', async () => {
    const mine = userIdFor('student');
    await sql(
      `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, peer_review_enabled)
       VALUES ($1, $1, $1, 'Species list', 'peer_reviewed', true)`,
      [mine],
    );
    await sql(
      `INSERT INTO artifact_versions
         (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
       VALUES ($1, $1, 1, 'list.csv', 'csv', 1, 'files/list', 'ready', '')`,
      [mine],
    );
    await sql(
      `INSERT INTO comments (id, artifact_id, author_id, kind, body)
       VALUES ($1, $1, $2, 'peer_feedback', 'What works: the names')`,
      [mine, DIANE],
    );
    const { threads } = await read<Feedback>('student', '/me/feedback');
    expect(threads).toMatchObject([
      { messages: [{ author: 'Diane Keza', kind: 'peer_feedback', byStudent: false }] },
    ]);
    // Nobody gives feedback on their own draft.
    await call('student', 'get', `/peer-drafts/${mine}`).expect(404);
    const board = await read<EvidenceList>('student', '/artifacts');
    expect(board.artifacts).toMatchObject([{ isOpenToClassmates: true }]);
    await call('student', 'post', `/artifacts/${mine}/submit`, { note: '' }).expect(204);
    expect((await read<EvidenceList>('student', '/artifacts')).artifacts).toMatchObject([
      { isOpenToClassmates: false, status: 'under_review' },
    ]);
    await call('course_lead', 'patch', `/artifacts/${mine}/peer-review`, { enabled: false }).expect(
      409,
    );
  });
});
