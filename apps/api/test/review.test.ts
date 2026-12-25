import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { Database } from '../src/database.ts';
import { writeEmail } from '../src/email/templates.ts';
import type { Feedback } from '../src/review/feedback.controller.ts';
import type {
  NotificationInbox,
  NotificationPrefs,
} from '../src/notifications/notifications.controller.ts';
import type { EmailTemplates } from '../src/outbox.ts';
import { ReviewClock } from '../src/review/clock.ts';
import type { BatchResult, Queue, Review, ReviewStaff } from '../src/review/review.controller.ts';
import { SecretBox } from '../src/secret-box.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

const HOME_COHORT = '019b0000-0000-7000-8000-000000000c01';
const OTHER_COHORT = '019b0000-0000-7000-8000-000000000c02';
const ARTIFACT = '019b0000-0000-7000-8000-00000000a001';
const PEOPLE = ['student', 'reviewer', 'course_lead', 'admin', 'funder'] as const;

let api: TestApi;

const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (role: Role, method: 'get' | 'post' | 'patch', path: string, body?: object) => {
  const agent = request(api.server);
  const sent = agent[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
  return body ? sent.send(body) : sent;
};
const submit = (note = '') => call('student', 'post', `/artifacts/${ARTIFACT}/submit`, { note });
const queue = async (role: Role, query = '') =>
  (await call(role, 'get', `/review/queue${query}`).expect(200)).body as Queue;
const itemId = async () => {
  const [item] = (await queue('admin')).items;
  if (!item) throw new Error('Nothing in the queue');
  return item.id;
};
const read = async (role: Role, id: string) =>
  (await call(role, 'get', `/review/items/${id}`).expect(200)).body as Review;
const decide = (role: Role, id: string, action: string, message = '', versionNo = 1) =>
  call(role, 'post', `/review/items/${id}/decision`, { action, message, versionNo });
const assign = (role: Role, id: string, to: Role | null) =>
  call(role, 'post', `/review/items/${id}/assign`, { assigneeId: to && userIdFor(to) });
const inbox = async (role: Role) =>
  (await call(role, 'get', '/notifications').expect(200)).body as NotificationInbox;
const unread = async (role: Role) =>
  ((await call(role, 'get', '/notifications/unread').expect(200)).body as { unread: number })
    .unread;
const statusOf = async () =>
  (
    await sql<{ status: string; verified_version: number | null }>(
      'SELECT status, verified_version FROM artifacts WHERE id = $1',
      [ARTIFACT],
    )
  ).rows[0];
const emails = async () =>
  (
    await sql<{ user_id: string; template: string }>(
      'SELECT user_id, template FROM email_outbox ORDER BY created_at, id',
    )
  ).rows.map(({ user_id, template }) => ({
    to: PEOPLE.find((role) => userIdFor(role) === user_id),
    template,
  }));

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of PEOPLE) {
    await sql(`INSERT INTO users (id, email, full_name, status) VALUES ($1, $2, $3, 'active')`, [
      userIdFor(role),
      `${role}@example.test`,
      `The ${role}`,
    ]);
    await sql('INSERT INTO user_roles (user_id, role) VALUES ($1, $2)', [userIdFor(role), role]);
  }
  await sql(`INSERT INTO cohorts (id, name, starts_on) VALUES ($1, 'Other', '2027-01-11')`, [
    OTHER_COHORT,
  ]);
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT $1, $1, $2, v.id FROM course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [userIdFor('student'), HOME_COHORT],
  );
});
afterAll(() => api.close());

beforeEach(async () => {
  await sql('DELETE FROM notifications');
  await sql('DELETE FROM notification_prefs');
  await sql('DELETE FROM review_items');
  await sql('DELETE FROM comments');
  await sql('DELETE FROM evidence_links');
  await sql('DELETE FROM artifact_versions');
  await sql('DELETE FROM artifacts');
  await sql('DELETE FROM email_outbox');
  await sql('DELETE FROM staff_cohorts');
  await sql(`UPDATE settings SET value = 'false' WHERE key = 'sla.pause_weekends'`);
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role)
     VALUES ($1, $3, 'reviewer'), ($2, $3, 'course_lead')`,
    [userIdFor('reviewer'), userIdFor('course_lead'), HOME_COHORT],
  );
  await sql(
    `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
     VALUES ($1, $2, $2, 'Plot map', 'draft')`,
    [ARTIFACT, userIdFor('student')],
  );
  await sql(
    `INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                    storage_key, state, sha256)
     SELECT gen_random_uuid(), $1, n, 'map.csv', 'csv', 1, 'key-' || n, 'ready', ''
       FROM generate_series(1, 2) AS n`,
    [ARTIFACT],
  );
  await sql(
    `INSERT INTO evidence_links SELECT $1, id FROM outcomes WHERE title IN ('Plot map', 'Data sheets')`,
    [ARTIFACT],
  );
});

describe('sending work for review', () => {
  it('[J7] [FR-REV-001] puts it in the queue of its cohort, once', async () => {
    await submit('I drew the scale bar again').expect(204);
    expect(await statusOf()).toEqual({ status: 'under_review', verified_version: null });
    await submit().expect(409);

    for (const role of ['reviewer', 'course_lead', 'admin'] as const) {
      const { items, found, open } = await queue(role);
      expect(found).toBe(1);
      expect(open).toEqual({ mine: 0, all: 1 });
      expect(items).toMatchObject([
        {
          title: 'Plot map',
          status: 'under_review',
          student: { fullName: 'The student' },
          courseCode: 'RES 202',
          module: { position: 2, title: 'Maps and data sheets' },
          outcomes: [{ code: '2.1' }, { code: '2.2' }],
          standing: 'on_time',
          answeredAt: null,
          assignee: null,
        },
      ]);
    }
    const review = await read('reviewer', await itemId());
    expect(review.note).toBe('I drew the scale bar again');
    expect(review.artifact).toMatchObject({ id: ARTIFACT, mine: false });
    await call('student', 'get', '/review/queue').expect(403);
    await call('funder', 'get', '/review/queue').expect(403);
  });

  it('refuses a file that has not passed its check, and what is verified', async () => {
    await sql(`UPDATE artifacts SET status = 'quarantined'`);
    await submit().expect(409);
    await sql(`UPDATE artifacts SET status = 'verified', verified_version = 1`);
    const refused = await submit().expect(409);
    expect(refused.body).toMatchObject({ code: 'ALREADY_VERIFIED_LOCKED' });
  });
});

describe('deciding', () => {
  it('[J8] [FR-REV-003] [FR-NTF-001] verifies, tells the student and keeps a record', async () => {
    await submit();
    const id = await itemId();
    await decide('reviewer', id, 'verify', 'Easy to follow').expect(204);
    expect(await statusOf()).toEqual({ status: 'verified', verified_version: 1 });
    expect((await queue('reviewer')).open).toEqual({ mine: 0, all: 0 });
    expect((await queue('reviewer', '?state=decided')).items).toMatchObject([{ id }]);
    expect(await emails()).toEqual([{ to: 'student', template: 'evidence_verified' }]);
    const { rows } = await sql(
      `SELECT actor_id, target_id FROM audit_log WHERE action = 'review.verified'`,
    );
    expect(rows).toEqual([{ actor_id: userIdFor('reviewer'), target_id: ARTIFACT }]);
    await decide('admin', id, 'request_revision', 'Wait').expect(409);
  });

  it('[J7] [FR-FDB-002] [FR-FDB-003] [FR-FDB-004] asks for a change, and gets it back', async () => {
    await submit();
    const first = await itemId();
    await assign('course_lead', first, 'reviewer').expect(204);
    await decide('reviewer', first, 'request_revision').expect(400);
    await decide('reviewer', first, 'request_revision', 'Add a north arrow').expect(204);
    expect((await statusOf())?.status).toBe('revision_needed');

    const feedback = async () =>
      ((await call('student', 'get', '/me/feedback').expect(200)).body as Feedback).threads;
    expect(await feedback()).toMatchObject([
      {
        artifactId: ARTIFACT,
        status: 'revision_needed',
        messages: [
          {
            author: 'The reviewer',
            mine: false,
            kind: 'revision_prompt',
            state: 'open',
            body: 'Add a north arrow',
          },
        ],
      },
    ]);
    const answer = { artifactId: ARTIFACT, body: 'Top right?' };
    await call('student', 'post', '/comments', answer).expect(204);
    await submit('Done').expect(204);
    const second = await itemId();
    expect(second).not.toBe(first);
    const review = await read('reviewer', second);
    expect(review.assignee?.fullName).toBe('The reviewer');
    expect(review.messages).toMatchObject([
      { state: 'addressed', mine: true },
      { byStudent: true, author: null, body: 'Top right?' },
    ]);
    await decide('reviewer', second, 'verify').expect(204);
    expect((await feedback())[0]?.messages[0]?.state).toBe('resolved');
    expect(await emails()).toEqual([
      { to: 'reviewer', template: 'review_assigned' },
      { to: 'student', template: 'revision_requested' },
      { to: 'reviewer', template: 'new_feedback' },
      { to: 'reviewer', template: 'review_assigned' },
      { to: 'student', template: 'evidence_verified' },
    ]);
  });

  it('[FR-REV-006] stops the clock with the first answer, and still waits for a decision', async () => {
    await submit();
    const id = await itemId();
    await sql(`UPDATE review_items SET submitted_at = now() - interval '25 hours'`);
    expect((await queue('reviewer')).items[0]).toMatchObject({ standing: 'late' });
    await decide('reviewer', id, 'feedback', 'Nice lines').expect(204);
    const [item] = (await queue('reviewer', '?state=answered')).items;
    expect(item?.answeredAt).not.toBeNull();
    expect((await queue('reviewer', '?state=waiting')).found).toBe(0);
    expect((await queue('reviewer', '?standing=late')).found).toBe(0);
    await decide('reviewer', id, 'verify').expect(204);
    const { rows } = await sql<{ first: boolean }>(
      'SELECT first_response_at < decided_at AS first FROM review_items',
    );
    expect(rows).toEqual([{ first: true }]);
  });

  it('[FR-EVD-010] keeps the version verified before when a newer one is not', async () => {
    await sql(`UPDATE artifacts SET verified_version = 1, current_version = 2`);
    await submit().expect(204);
    const id = await itemId();
    const old = await decide('reviewer', id, 'request_revision', 'Look again', 1).expect(409);
    expect(old.body).toMatchObject({ code: 'CONFLICT_REVISION' });
    await decide('reviewer', id, 'request_revision', 'Look again', 2).expect(204);
    expect(await statusOf()).toEqual({ status: 'revision_needed', verified_version: 1 });
  });

  it('[FR-REV-004] decides about several at once, and says which ones it could not', async () => {
    const second = '019b0000-0000-7000-8000-00000000a002';
    await sql(
      `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       VALUES ($1, $2, $2, 'Field notes', 'draft')`,
      [second, userIdFor('student')],
    );
    await sql(
      `INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                      storage_key, state, sha256)
       VALUES (gen_random_uuid(), $1, 1, 'notes.csv', 'csv', 1, 'key-second', 'ready', '')`,
      [second],
    );
    await sql(`INSERT INTO evidence_links SELECT $1, id FROM outcomes WHERE title = 'Plot map'`, [
      second,
    ]);
    await submit().expect(204);
    await call('student', 'post', `/artifacts/${second}/submit`, { note: '' }).expect(204);
    const items = (await queue('reviewer')).items.map(({ id, versionNo }) => ({ id, versionNo }));
    expect(items).toHaveLength(2);
    const batch = (role: Role, action: string, message: string, chosen: object[] = items) =>
      call(role, 'post', '/review/batch', { action, message, items: chosen });

    await batch('student', 'verify', '').expect(403);
    await batch('reviewer', 'verify', '', []).expect(400);
    await batch('reviewer', 'feedback', ' ').expect(400);
    await batch('reviewer', 'feedback', 'Good start').expect(200, { refused: [] });
    expect((await queue('reviewer', '?state=answered')).found).toBe(2);

    // The student sent a newer file of one of them, and one is from nowhere.
    const [one, other] = items;
    const nowhere = '019b0000-0000-7000-8000-00000000ffff';
    const answer = await batch('reviewer', 'verify', 'Clear and complete', [
      { ...one, versionNo: 9 },
      { id: nowhere, versionNo: 1 },
      { ...other },
    ]).expect(200);
    expect((answer.body as BatchResult).refused).toEqual([
      { id: one?.id, reason: 'The student sent a newer file. Look at it first' },
      { id: nowhere, reason: 'We could not find that' },
    ]);
    const left = await queue('reviewer');
    expect(left.items.map(({ id }) => id)).toEqual([one?.id]);
    const { rows } = await sql<{ body: string }>('SELECT body FROM comments ORDER BY body');
    expect(rows.map(({ body }) => body)).toEqual([
      'Clear and complete',
      'Good start',
      'Good start',
    ]);
  });

  it('lets nobody decide about their own work', async () => {
    const own = userIdFor('admin');
    await sql(
      `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
       SELECT $1, $1, cohort_id, course_version_id FROM enrollments WHERE id = $2
       ON CONFLICT DO NOTHING`,
      [own, userIdFor('student')],
    );
    await sql(
      `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       VALUES ($1, $1, $1, 'Mine', 'under_review')`,
      [own],
    );
    await sql(
      `INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type,
                                      size_bytes, storage_key, state, sha256)
       VALUES ($1, $1, 1, 'map.csv', 'csv', 1, 'key-mine', 'ready', '')`,
      [own],
    );
    await sql('INSERT INTO evidence_links SELECT $1, id FROM outcomes LIMIT 1', [own]);
    await sql(
      'INSERT INTO review_items (id, enrollment_id, artifact_id, version_no) VALUES ($1, $1, $1, 1)',
      [own],
    );
    await decide('admin', own, 'verify').expect(403);
  });
});

describe('who reviews what', () => {
  it('[J9] [FR-REV-005] the course lead hands out reviews, and a reviewer does not', async () => {
    await submit();
    const id = await itemId();
    await assign('reviewer', id, 'reviewer').expect(403);
    await assign('course_lead', id, 'student').expect(404);
    await assign('course_lead', id, 'reviewer').expect(204);
    const { items, open } = await queue('reviewer', '?whose=mine');
    expect(items[0]?.assignee).toEqual({ id: userIdFor('reviewer'), fullName: 'The reviewer' });
    expect(open.mine).toBe(1);
    const staff = async () =>
      ((await call('course_lead', 'get', '/review/staff').expect(200)).body as ReviewStaff).staff;
    expect(await staff()).toEqual([
      { id: userIdFor('course_lead'), fullName: 'The course_lead', openReviews: 0 },
      { id: userIdFor('reviewer'), fullName: 'The reviewer', openReviews: 1 },
    ]);
    await assign('course_lead', id, null).expect(204);
    expect((await queue('reviewer', '?whose=mine')).found).toBe(0);
    await call('reviewer', 'get', '/review/staff').expect(403);
  });

  it('[J25] [FR-AUTH-011] a review from another cohort opens that item and nothing else', async () => {
    await sql('UPDATE staff_cohorts SET cohort_id = $1 WHERE staff_id = $2', [
      OTHER_COHORT,
      userIdFor('reviewer'),
    ]);
    await submit();
    const id = await itemId();
    const second = '019b0000-0000-7000-8000-00000000a002';
    await sql(
      `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       VALUES ($1, $2, $2, 'Diary', 'draft')`,
      [second, userIdFor('student')],
    );
    expect((await queue('reviewer')).found).toBe(0);
    await call('reviewer', 'get', `/review/items/${id}`).expect(404);
    await decide('reviewer', id, 'verify').expect(404);

    await assign('course_lead', id, 'reviewer').expect(204);
    expect((await queue('reviewer')).found).toBe(1);
    expect((await read('reviewer', id)).student.fullName).toBe('The student');
    await call('reviewer', 'get', `/artifacts/${second}`).expect(404);

    await assign('course_lead', id, null).expect(204);
    await call('reviewer', 'get', `/review/items/${id}`).expect(404);
    await call('reviewer', 'get', `/artifacts/${ARTIFACT}`).expect(404);
  });
});

it('[FR-REV-002] [FR-REV-007] filters by student, course, module, state and time', async () => {
  await submit();
  const { items } = await queue('reviewer');
  await sql(`UPDATE review_items SET submitted_at = now() - interval '20 hours'`);
  const module = items[0]?.module.id ?? '';
  for (const [query, found] of [
    ['student=STUD', 1],
    ['student=100%25', 0],
    ['course=RES%20202', 1],
    ['course=RES%20101', 0],
    [`module=${module}`, 1],
    [`module=${userIdFor('admin')}`, 0],
    ['standing=at_risk', 1],
    ['standing=late', 0],
    ['state=waiting', 1],
    ['state=decided', 0],
    ['sort=student', 1],
    ['sort=newest', 1],
  ] as const) {
    expect((await queue('reviewer', `?${query}`)).found, query).toBe(found);
  }
  expect((await queue('reviewer')).weekendsCount).toBe(true);
  await sql(`UPDATE settings SET value = 'true' WHERE key = 'sla.pause_weekends'`);
  expect((await queue('reviewer')).weekendsCount).toBe(false);
});

it('has made-up people to try it with, also after a second run', async () => {
  for (const seed of ['demo-people', 'demo-people'] as const) {
    await runSeed(api.database.migratorUrl, seed);
  }
  const { items, open } = await queue('admin');
  expect(open.all).toBe(14);
  expect(items.map(({ standing }) => standing)).toEqual([
    'late',
    'at_risk',
    'at_risk',
    'at_risk',
    ...Array.from({ length: 10 }, () => 'on_time'),
  ]);
  const review = await read('reviewer', items[0]?.id ?? '');
  expect(review.artifact.preview).toMatchObject({ kind: 'table', rowCount: 24 });
  expect((await queue('admin', '?state=decided')).found).toBe(7);
});

it('leaves out practice cohorts', async () => {
  await submit();
  await sql('UPDATE cohorts SET is_sandbox = true WHERE id = $1', [HOME_COHORT]);
  expect((await queue('admin')).open.all).toBe(0);
  await sql('UPDATE cohorts SET is_sandbox = false');
});

describe('what is new', () => {
  it('[FR-NTF-001] tells the student about each answer, and staff about their reviews', async () => {
    await submit().expect(204);
    const id = await itemId();
    await assign('course_lead', id, 'reviewer').expect(204);
    await decide('reviewer', id, 'feedback', 'Nice').expect(204);
    await decide('reviewer', id, 'request_revision', 'Add a scale bar').expect(204);
    const reply = { artifactId: ARTIFACT, body: 'Where?' };
    await call('student', 'post', '/comments', reply).expect(204);

    const student = await inbox('student');
    expect(student.unread).toBe(2);
    expect(student.items).toMatchObject([
      { kind: 'revision_requested', title: 'Plot map', isRead: false },
      { kind: 'new_feedback', href: `/studio/feedback?about=${ARTIFACT}` },
    ]);
    expect((await inbox('reviewer')).items).toMatchObject([
      { kind: 'new_feedback', href: `/ops/queue?item=${id}` },
      { kind: 'review_assigned', href: `/ops/queue?item=${id}` },
    ]);
    expect(await unread('admin')).toBe(0);
  });

  it('marks what is about one piece of evidence as read, or everything', async () => {
    await submit().expect(204);
    await decide('reviewer', await itemId(), 'feedback', 'Nice').expect(204);
    const other = '019b0000-0000-7000-8000-00000000a002';
    await call('student', 'post', '/notifications/read', { artifactId: other }).expect(204);
    expect(await unread('student')).toBe(1);
    const thread = async () =>
      ((await call('student', 'get', '/me/feedback').expect(200)).body as Feedback).threads[0];
    expect(await thread()).toMatchObject({ unread: true });
    await call('reviewer', 'post', '/notifications/read', {}).expect(204);
    expect(await unread('student')).toBe(1);
    await call('student', 'post', '/notifications/read', { artifactId: ARTIFACT }).expect(204);
    expect(await unread('student')).toBe(0);
    expect(await thread()).toMatchObject({ unread: false });
    expect((await inbox('student')).items).toMatchObject([{ isRead: true }]);
  });

  it('says nothing more about evidence that the person can no longer see', async () => {
    await submit().expect(204);
    const id = await itemId();
    await assign('course_lead', id, 'reviewer').expect(204);
    await assign('course_lead', id, null).expect(204);
    expect(await unread('reviewer')).toBe(1);
    await sql('DELETE FROM staff_cohorts');
    expect(await inbox('reviewer')).toEqual({ unread: 0, items: [] });
  });

  it('[FR-NTF-002] sends no email that somebody turned off, and still tells them here', async () => {
    const prefs = async () =>
      (await call('student', 'get', '/notification-prefs').expect(200)).body as NotificationPrefs;
    expect(await prefs()).toEqual({ feedbackEmail: true, reviewsEmail: true, summaryEmail: false });
    await call('student', 'patch', '/notification-prefs', { feedbackEmail: false }).expect(204);
    expect(await prefs()).toEqual({
      feedbackEmail: false,
      reviewsEmail: true,
      summaryEmail: false,
    });

    await submit().expect(204);
    await decide('reviewer', await itemId(), 'verify').expect(204);
    expect(await emails()).toEqual([]);
    expect(await unread('student')).toBe(1);
    await call('student', 'patch', '/notification-prefs', { feedbackEmail: true }).expect(204);
    expect(await prefs()).toEqual({ feedbackEmail: true, reviewsEmail: true, summaryEmail: false });
  });
});

describe('the clock', () => {
  const HOUR = 3_600_000;
  /** Seven in the morning in Rwanda, on a Wednesday. */
  const MORNING = Date.parse('2027-01-13T05:00:00Z');
  const box = new SecretBox(
    loadConfig({
      DATABASE_URL: 'postgres://nowhere',
      APP_ORIGIN,
      ENCRYPTION_KEYS: `test:${Buffer.alloc(32, 9).toString('base64')}`,
    }).ENCRYPTION_KEYS,
  );
  const logger = pino({ level: 'silent' });
  let database: Database;
  let sends = 0;
  beforeAll(() => {
    database = new Database(api.database.appUrl, 2, logger);
  });
  afterAll(() => database.close());

  /** What it does when it looks at this moment. */
  const lookAt = async (moment: number) => {
    const sendEmail = () => {
      sends += 1;
    };
    const parts = { database, box, logger, appOrigin: APP_ORIGIN, sendEmail };
    const clock = new ReviewClock({ ...parts, now: () => moment });
    clock.wake();
    await clock.idle();
  };
  const sentAt = async (moment: number, id = ARTIFACT) => {
    await sql('UPDATE review_items SET submitted_at = $1 WHERE artifact_id = $2', [
      new Date(moment),
      id,
    ]);
  };
  const written = async (template: keyof EmailTemplates) =>
    (
      await sql<{ id: string; user_id: string; payload_enc: Buffer }>(
        'SELECT id, user_id, payload_enc FROM email_outbox WHERE template = $1 ORDER BY id',
        [template],
      )
    ).rows.map(({ id, user_id, payload_enc }) => ({
      to: PEOPLE.find((role) => userIdFor(role) === user_id),
      text: writeEmail(template, 'X', JSON.parse(box.open(payload_enc, id)) as never, {
        appOrigin: APP_ORIGIN,
      }).text,
    }));
  it('takes files out of storage that nobody can open any more', async () => {
    const now = Date.now();
    const gone = async (moment: number) => {
      await lookAt(moment);
      const { rows } = await sql<{ id: string }>(
        'SELECT id FROM artifact_versions WHERE artifact_id = $1 AND file_gone_at IS NOT NULL',
        [ARTIFACT],
      );
      return rows.length;
    };
    const queued = async () => (await sql('SELECT storage_key FROM files_to_remove')).rows.length;
    await sql('UPDATE artifacts SET deleted_at = NULL WHERE id = $1', [ARTIFACT]);
    expect(await gone(now + 40 * 24 * HOUR)).toBe(0);
    const before = await queued();
    await sql('UPDATE artifacts SET deleted_at = $1 WHERE id = $2', [new Date(now), ARTIFACT]);
    expect(await gone(now + 29 * 24 * HOUR)).toBe(0);
    expect(await gone(now + 31 * 24 * HOUR)).toBeGreaterThan(0);
    expect(await queued()).toBeGreaterThan(before);
    await sql('UPDATE artifacts SET deleted_at = NULL WHERE id = $1', [ARTIFACT]);
    await sql('UPDATE artifact_versions SET file_gone_at = NULL');
  });

  it('[NFR-CMP-002] deletes what has been kept long enough, and nothing else', async () => {
    const now = Date.now();
    const day = 24 * HOUR;
    const person = userIdFor('student');
    const session = (days: number) =>
      sql(
        `INSERT INTO sessions (id, user_id, token_hash, csrf_secret, expires_at)
         VALUES (gen_random_uuid(), $1, decode(md5(random()::text), 'hex'), 'x', $2)`,
        [person, new Date(now + days * day)],
      );
    await sql('DELETE FROM sessions');
    for (const days of [-31, -29, 1]) await session(days);
    const count = async (from: string) =>
      (await sql<{ n: number }>(`SELECT count(*)::int AS n FROM ${from}`)).rows[0]?.n;
    const works = [await count('artifacts'), await count('users'), await count('audit_log')];

    await lookAt(now);
    expect(await count('sessions')).toBe(2);

    // Thirteen months later, everything that only served for a while is gone. The work is not.
    await lookAt(now + 400 * day);
    for (const table of ['sessions', 'invitations', 'audit_ip', 'notifications']) {
      expect(await count(table), table).toBe(0);
    }
    expect([await count('artifacts'), await count('users'), await count('audit_log')]).toEqual(
      works,
    );
  });

  /** A second piece of evidence that waits. */
  const addAnother = async () => {
    const id = '019b0000-0000-7000-8000-00000000a009';
    await sql(
      `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       VALUES ($1, $2, $2, 'Soil notes', 'under_review')`,
      [id, userIdFor('student')],
    );
    await sql(
      `INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type,
                                      size_bytes, storage_key, state, sha256)
       VALUES ($1, $1, 1, 'soil.csv', 'csv', 1, 'key-soil', 'ready', '')`,
      [id],
    );
    await sql(
      `INSERT INTO review_items (id, enrollment_id, artifact_id, version_no)
       VALUES ($1, $2, $1, 1)`,
      [id, userIdFor('student')],
    );
    return id;
  };

  it('[FR-NTF-001] [FR-REV-007] warns once, after 80% of the time, whoever has the review', async () => {
    await submit().expect(204);
    const id = await itemId();
    await assign('course_lead', id, 'reviewer').expect(204);
    await sentAt(MORNING - 19 * HOUR);
    await lookAt(MORNING);
    expect(await written('review_due')).toEqual([]);

    await lookAt(MORNING + HOUR);
    await lookAt(MORNING + 2 * HOUR);
    expect(await written('review_due')).toMatchObject([{ to: 'reviewer' }]);
    expect((await written('review_due'))[0]?.text).toContain(
      `“Plot map” has no answer yet.\n\nStudents should hear from us within 24 hours. A short message counts as an answer.\n\nOpen the review:\n${APP_ORIGIN}/ops/queue?item=${id}`,
    );
    expect((await inbox('reviewer')).items).toMatchObject([
      { kind: 'review_due', title: 'Plot map', href: `/ops/queue?item=${id}` },
      { kind: 'review_assigned' },
    ]);
    expect(await unread('course_lead')).toBe(0);
  });

  it('tells the course leads when nobody has the review, then reviewers, then administrators', async () => {
    const told = async () => {
      await sql('DELETE FROM email_outbox');
      await sql('UPDATE review_items SET warned_at = NULL');
      await lookAt(MORNING);
      return (await written('review_due')).map(({ to }) => to);
    };
    await submit().expect(204);
    await sentAt(MORNING - 30 * HOUR);
    expect(await told()).toEqual(['course_lead']);
    await sql(`DELETE FROM staff_cohorts WHERE role = 'course_lead'`);
    expect(await told()).toEqual(['reviewer']);
    await sql('DELETE FROM staff_cohorts');
    expect(await told()).toEqual(['admin']);
  });

  it('says nothing about work that has an answer, that is gone, or from a practice cohort', async () => {
    await submit().expect(204);
    await sentAt(MORNING - 30 * HOUR);
    await sql('UPDATE artifacts SET deleted_at = now()');
    await lookAt(MORNING);
    await sql('UPDATE artifacts SET deleted_at = NULL');
    await sql('UPDATE cohorts SET is_sandbox = true WHERE id = $1', [HOME_COHORT]);
    await lookAt(MORNING);
    await sql('UPDATE cohorts SET is_sandbox = false WHERE id = $1', [HOME_COHORT]);
    await sql('UPDATE review_items SET first_response_at = now()');
    await lookAt(MORNING);
    expect(await written('review_due')).toEqual([]);
  });

  it('waits over the weekend when weekends do not count', async () => {
    await submit().expect(204);
    const friday = Date.parse('2027-01-15T14:00:00Z');
    await sentAt(friday);
    await sql(`UPDATE settings SET value = 'true' WHERE key = 'sla.pause_weekends'`);
    await lookAt(friday + 48 * HOUR);
    expect(await written('review_due')).toEqual([]);
    await lookAt(friday + 70 * HOUR);
    expect(await written('review_due')).toHaveLength(1);
  });

  it('sends one email about several pieces, and none to people who turned it off', async () => {
    await submit().expect(204);
    const other = await addAnother();
    await sentAt(MORNING - 30 * HOUR);
    await sentAt(MORNING - 30 * HOUR, other);
    await lookAt(MORNING);
    const [email, ...more] = await written('review_due');
    expect(more).toEqual([]);
    expect(email?.text).toMatch(/” and 1 more have no answer yet[^]*\/ops\/queue\n/);
    expect(await unread('course_lead')).toBe(2);

    await sql('DELETE FROM email_outbox');
    await sql('UPDATE review_items SET warned_at = NULL');
    await call('course_lead', 'patch', '/notification-prefs', { reviewsEmail: false }).expect(204);
    await lookAt(MORNING);
    expect(await emails()).toEqual([]);
    expect(await unread('course_lead')).toBe(4);
  });

  it('[FR-NTF-003] sums up every morning for staff who ask, when something waits', async () => {
    for (const role of ['reviewer', 'student', 'admin'] as const) {
      await call(role, 'patch', '/notification-prefs', { summaryEmail: true }).expect(204);
    }
    expect(
      (await sql('SELECT 1 FROM notification_prefs WHERE last_summary_on IS NULL')).rowCount,
    ).toBe(0);
    await sql(`UPDATE notification_prefs SET last_summary_on = '2027-01-10'`);
    await lookAt(MORNING - 24 * HOUR);
    expect(await emails()).toEqual([]);

    await submit().expect(204);
    const other = await addAnother();
    await sentAt(MORNING - 30 * HOUR);
    await sentAt(MORNING - 20 * HOUR, other);
    await sql('UPDATE review_items SET warned_at = now()');
    await lookAt(MORNING - 60_000);
    expect(await emails()).toEqual([]);
    const before = sends;
    await lookAt(MORNING);
    await lookAt(MORNING + HOUR);
    expect(sends).toBe(before + 1);
    const summaries = await written('daily_summary');
    expect(summaries.map(({ to }) => to).toSorted()).toEqual(['admin', 'reviewer']);
    expect(summaries[0]?.text).toContain(
      '2 pieces of evidence wait for a decision.\n\nWithout an answer for more than 24 hours: 1.\n\nWithout an answer, and due soon: 1.',
    );
    await lookAt(MORNING + 24 * HOUR);
    expect(await written('daily_summary')).toHaveLength(4);
  });

  it('looks when anybody uses the studio, and not at every request', async () => {
    const wake = vi.spyOn(ReviewClock.prototype, 'wake');
    const fresh = await startTestApi();
    try {
      for (let n = 0; n < 3; n += 1) await request(fresh.server).get('/healthz').expect(200);
      expect(wake).toHaveBeenCalledTimes(1);
    } finally {
      await fresh.close();
      wake.mockRestore();
    }
  });
});
