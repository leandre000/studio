import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Dashboard, Engagement } from '../src/home/home.controller.ts';
import type { WorkbookDetail } from '../src/workbook/workbook.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
const student = userIdFor('student');

const call = (method: 'get' | 'post' | 'patch', path: string, role: Role = 'student') => {
  const agent = request(api.server);
  return agent[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};
const sql = (text: string, values: unknown[] = []) =>
  api.database.admin.query<{ id: string }>(text, values);
const dashboard = async () => (await call('get', '/me/dashboard').expect(200)).body as Dashboard;
const engagement = async () => (await call('get', '/me/engagement').expect(200)).body as Engagement;

const join = (code: string) =>
  sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), $1, h.id, v.id
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id WHERE c.code = $2`,
    [student, code],
  );
/** Evidence for every outcome of a course whose code starts like this. */
const addEvidence = (outcome: string, status: string) =>
  sql(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, verified_version)
       SELECT gen_random_uuid(), $1, id, 'Plot counts', $3,
              CASE WHEN $3 = 'verified' THEN 1 END
         FROM enrollments WHERE user_id = $1 ORDER BY created_at LIMIT 1 RETURNING id, enrollment_id)
     INSERT INTO evidence_links
     SELECT made.id, o.id FROM made JOIN enrollments e ON e.id = made.enrollment_id
       JOIN modules m ON m.course_version_id = e.course_version_id
       JOIN outcomes o ON o.module_id = m.id WHERE o.code LIKE $2 || '%'`,
    [student, outcome, status],
  );
async function write(moduleTitle: string, text: string): Promise<WorkbookDetail> {
  const { rows } = await sql('SELECT id FROM modules WHERE title = $1', [moduleTitle]);
  const opened = await call('post', '/workbooks').send({ moduleId: rows[0]?.id }).expect(200);
  const path = `/workbooks/${(opened.body as { id: string }).id}`;
  const workbook = (await call('get', path).expect(200)).body as WorkbookDetail;
  const [section] = workbook.sections;
  await call('patch', `${path}/sections/${section?.id ?? ''}`)
    .send({ revision: section?.revision, contentMd: text })
    .expect(200);
  return workbook;
}

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  await sql(`INSERT INTO users (id, email, full_name) VALUES ($1, 's@example.test', 'S')`, [
    student,
  ]);
  // So that no test depends on today's date.
  await sql(`UPDATE modules SET due_at = now() + interval '60 days' WHERE due_at IS NOT NULL`);
});
afterAll(() => api.close());
beforeEach(async () => {
  for (const table of [
    'review_items',
    'evidence_links',
    'artifact_versions',
    'artifacts',
    'workbooks',
    'enrollments',
    'engagement_weeks',
    'achievements',
    'celebrations',
    'user_prefs',
  ]) {
    await sql(`DELETE FROM ${table}`);
  }
});

describe('the dashboard', () => {
  it('waits for a course on the first day', async () => {
    const { nextAction, current, courses } = await dashboard();
    expect(nextAction).toEqual({ kind: 'wait_for_course' });
    expect(current).toBeNull();
    expect(courses.map(({ state }) => state)).toEqual(Array(6).fill('later'));
  });

  it('[FR-STU-001] [FR-STU-003] shows how far each course is', async () => {
    await join('RES 101');
    await addEvidence('', 'verified');
    await join('RES 202');
    const { courses, current } = await dashboard();
    expect(courses[0]).toMatchObject({ state: 'complete' });
    expect(courses[0]?.verifiedCount).toBe(courses[0]?.outcomeCount);
    expect(courses[1]).toMatchObject({ state: 'current', verifiedCount: 0, outcomeCount: 12 });
    expect(courses[2]?.state).toBe('later');
    expect(current?.code).toBe('RES 202');
  });

  it('[FR-MIL-001] [FR-STU-002] [FR-STU-005] shows the milestone, deadlines and what needs a change', async () => {
    await join('RES 202');
    await addEvidence('1.', 'verified');
    await addEvidence('2.1', 'revision_needed');
    const { current, readyForPortfolio } = await dashboard();
    expect(current?.outcomes.map(({ state }) => state).slice(0, 6)).toEqual([
      'verified',
      'verified',
      'verified',
      'verified',
      'revision_needed',
      'empty',
    ]);
    const open = current?.milestones.find(({ required, verified }) => verified < required);
    expect(current?.milestone).toBe(open?.name);
    expect(current?.milestone).toBeTruthy();
    expect(current?.deadlines.length).toBeGreaterThan(0);
    expect(current?.revisions.map(({ title }) => title)).toEqual(['Plot counts']);
    expect(readyForPortfolio).toHaveLength(1);
  });

  it('[FR-MIL-002] counts every required outcome towards staff verification', async () => {
    await join('RES 202');
    await addEvidence('1.', 'verified');
    const { current } = await dashboard();
    expect(current?.milestones.at(-1)).toEqual({
      name: 'staff_verification',
      required: 12,
      verified: 4,
    });
  });

  it('[FR-STU-002] suggests one next step, the most pressing first', async () => {
    await join('RES 202');
    expect((await dashboard()).nextAction).toMatchObject({
      kind: 'write',
      title: 'In the field',
      wordsLeft: 4000,
      dueAt: null,
      started: false,
    });
    await write('In the field', 'three more words');
    expect((await dashboard()).nextAction).toMatchObject({ wordsLeft: 3997, started: true });

    await sql(`UPDATE modules SET due_at = now() + interval '3 days' WHERE title = 'In the field'`);
    const soon = (await dashboard()).nextAction;
    expect(soon.kind === 'write' && soon.dueAt).toBeTruthy();
    await addEvidence('1.1', 'quarantined');
    expect((await dashboard()).nextAction).toEqual({ kind: 'replace_file', title: 'Plot counts' });
    await addEvidence('1.2', 'revision_needed');
    expect((await dashboard()).nextAction).toEqual({
      kind: 'revise',
      title: 'Plot counts',
      outcomeCode: '1.2',
    });
  });

  it('[FR-STU-004] adds up the words of the course against its target', async () => {
    await join('RES 202');
    await write('In the field', 'three more words');
    const words = (await dashboard()).current?.words;
    expect(words).toMatchObject({ written: 3, activeSeconds: 0 });
    expect(words?.target).toBeGreaterThanOrEqual(4000);
  });
});

describe('[FR-ENG-001] the writing week', () => {
  it('counts the words of this week against a goal the student sets', async () => {
    expect(await engagement()).toMatchObject({
      words: 0,
      goalWords: 1000,
      streakWeeks: 0,
      rested: false,
    });
    await join('RES 202');
    await write('In the field', 'three more words');
    await write('In the field', 'two words');
    await call('patch', '/me').send({ weeklyGoalWords: 1800 }).expect(204);
    expect(await engagement()).toMatchObject({ words: 2, goalWords: 1800 });
    await call('patch', '/me').send({ weeklyGoalWords: 5 }).expect(400);
  });

  it('counts a week once somebody has written for ten minutes', async () => {
    await join('RES 202');
    const { id } = await write('In the field', 'a start');
    const beat = async (minutesSince: number) => {
      await sql(
        `UPDATE engagement_weeks SET last_active_at = now() - make_interval(mins => $1::int)`,
        [minutesSince],
      );
      await call('post', `/workbooks/${id}/heartbeat`).expect(204);
    };
    for (const minutes of [4, 4]) await beat(minutes);
    expect((await engagement()).streakWeeks).toBe(0);
    // A long break starts again, so eight minutes and four are not a session.
    await beat(31);
    await beat(4);
    expect((await engagement()).streakWeeks).toBe(0);
    for (const minutes of [4, 4]) await beat(minutes);
    expect((await engagement()).streakWeeks).toBe(1);
  });

  it('[FR-ENG-009] is for the student alone', async () => {
    for (const path of ['/me/engagement', '/me/dashboard']) {
      await call('get', path, 'reviewer').expect(403);
    }
  });
});

describe('[FR-ENG-002] achievements', () => {
  const earned = async () =>
    (await engagement()).achievements.flatMap(({ code, earnedAt }) => (earnedAt ? [code] : []));
  /** Gives each piece of evidence a file. */
  const addFiles = (type: string) =>
    sql(
      `INSERT INTO artifact_versions
         (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
       SELECT gen_random_uuid(), id, 1, 'a', $1, 1, id, 'ready', '' FROM artifacts
        WHERE id NOT IN (SELECT artifact_id FROM artifact_versions)`,
      [type],
    );

  it('keeps the first 500 words, even when they are taken out again', async () => {
    await join('RES 202');
    await write('In the field', 'word '.repeat(499));
    expect(await earned()).toEqual([]);
    await write('In the field', 'word '.repeat(500));
    expect(await earned()).toEqual(['first_500_words']);
    await write('In the field', 'nothing');
    expect(await earned()).toEqual(['first_500_words']);
  });

  it('counts ten photos, and a verified table', async () => {
    await join('RES 202');
    for (let photo = 1; photo < 10; photo += 1) await addEvidence('1.1', 'draft');
    await addFiles('jpg');
    await addEvidence('1.1', 'draft');
    await addFiles('csv');
    expect(await earned()).toEqual([]);
    await addEvidence('1.1', 'draft');
    await addFiles('heic');
    expect(await earned()).toEqual(['field_photographer']);
    await addEvidence('1.2', 'verified');
    await addFiles('csv');
    expect(await earned()).toEqual([
      'first_verified_outcome',
      'field_photographer',
      'data_wrangler',
    ]);
  });

  it('counts rounds of changes, once the answer to them is verified', async () => {
    await join('RES 202');
    await addEvidence('1.1', 'verified');
    await sql(
      `INSERT INTO artifact_versions
              (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
       SELECT gen_random_uuid(), id, n, 'a.pdf', 'pdf', 3, id || '/' || n, 'ready', '1'
         FROM artifacts, generate_series(1, 6) n`,
    );
    const askForChanges = (from: number, to: number) =>
      sql(
        `INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, first_response_at,
                                   decided_at, decided_by, decision)
         SELECT gen_random_uuid(), enrollment_id, id, n, now(), now(), $1, 'revision_requested'
           FROM artifacts, generate_series($2::int, $3::int) n`,
        [student, from, to],
      );
    await askForChanges(1, 5);
    // The version that was verified is the first one, so nothing was answered.
    expect(await earned()).toEqual(['first_verified_outcome']);
    await sql('UPDATE artifacts SET current_version = 6, verified_version = 6');
    expect(await earned()).toEqual(['first_verified_outcome', 'revision_champion']);
  });
});

describe('[FR-ENG-003] what to celebrate', () => {
  const seen = (moments: string[]) => call('post', '/me/celebrations').send({ moments });

  it('names each verified outcome, milestone and course once', async () => {
    await join('RES 101');
    await addEvidence('1.1', 'verified');
    const { moments } = await engagement();
    expect(moments.map(({ kind }) => kind)).toEqual(['outcome', 'achievement']);
    expect(moments[0]).toMatchObject({ course: 'RES 101' });
    await seen(moments.map(({ key }) => key)).expect(204);
    expect((await engagement()).moments).toEqual([]);

    await addEvidence('', 'verified');
    const kinds = (await engagement()).moments.map(({ kind }) => kind);
    expect(kinds[0]).toBe('course');
    expect(kinds).toContain('milestone');
  });

  it('only keeps moments that were reached', async () => {
    await join('RES 101');
    await seen(['course:RES 101']).expect(204);
    await addEvidence('', 'verified');
    expect((await engagement()).moments[0]?.kind).toBe('course');
    await call('post', '/me/celebrations', 'reviewer')
      .send({ moments: ['x'] })
      .expect(403);
  });
});
