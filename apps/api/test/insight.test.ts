import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Analytics, Roster, StudentProfile } from '../src/insight/insight.controller.ts';
import { startTestApi, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
const student = userIdFor('student');

const read = (path: string, role: Role = 'reviewer') =>
  request(api.server).get(`/api/v1${path}`).set('x-test-role', role);
const sql = async <T extends object>(text: string, values: unknown[] = []) =>
  (await api.database.admin.query<T>(text, values)).rows;
const roster = async (role?: Role) =>
  ((await read('/students', role).expect(200)).body as Roster).students;
const analytics = async (query = '', role?: Role) =>
  (await read(`/analytics${query}`, role).expect(200)).body as Analytics;

/** Evidence for one outcome, sent this many hours ago and answered so many hours later. */
async function addReview(
  outcome: string,
  decision: 'verified' | 'revision_requested' | null,
  sentHoursAgo: number,
  answeredAfter = 0,
): Promise<void> {
  const status = { verified: 'verified', revision_requested: 'revision_needed' } as const;
  await sql(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, verified_version)
       SELECT gen_random_uuid(), $1, id, 'Counts ' || $2, $3, CASE WHEN $3 = 'verified' THEN 1 END
         FROM enrollments WHERE user_id = $1 RETURNING id, enrollment_id
     ), file AS (
       INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type,
                                      size_bytes, storage_key, state, sha256, created_at)
       SELECT gen_random_uuid(), id, 1, 'c.csv', 'csv', 1, 'test/' || id, 'ready', '',
              now() - $5 * interval '1 hour' FROM made
     ), linked AS (
       INSERT INTO evidence_links SELECT made.id, o.id
         FROM made JOIN enrollments e ON e.id = made.enrollment_id
         JOIN modules m ON m.course_version_id = e.course_version_id
         JOIN outcomes o ON o.module_id = m.id WHERE o.code = $2)
     INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, submitted_at,
                               first_response_at, decided_at, decided_by, decision, assignee_id)
     SELECT gen_random_uuid(), enrollment_id, id, 1, now() - $5 * interval '1 hour', at, at,
            CASE WHEN $4::text IS NOT NULL THEN $6::uuid END, $4, $6
       FROM made, (SELECT CASE WHEN $4::text IS NOT NULL
                          THEN now() - ($5 - $7) * interval '1 hour' END AS at) AS t`,
    [
      student,
      outcome,
      decision ? status[decision] : 'under_review',
      decision,
      sentHoursAgo,
      userIdFor('reviewer'),
      answeredAfter,
    ],
  );
}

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
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id, created_at)
     SELECT gen_random_uuid(), $1, h.id, v.id, now() - interval '60 days'
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [student],
  );
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) SELECT $1, id, 'reviewer' FROM cohorts`,
    [userIdFor('reviewer')],
  );
  await sql(`UPDATE cohorts SET starts_on = now() - interval '60 days'`);
  await sql(`UPDATE modules SET due_at = now() + interval '60 days'`);
  await addReview('1.1', 'verified', 30, 10);
  await addReview('1.2', 'revision_requested', 24 * 9, 20);
  await addReview('1.3', null, 5);
});
afterAll(() => api.close());

describe('[FR-ANL-001] [FR-MIL-003] [FR-REV-008] the students somebody looks after', () => {
  it('come with their milestones, how they are doing, and why', async () => {
    const [found, ...others] = await roster();
    expect(others).toEqual([]);
    expect(found).toMatchObject({
      id: student,
      fullName: 'The student',
      health: 'needs_conversation',
      reasons: [{ kind: 'old_requests', count: 1 }],
      openRequests: 1,
      waitingForReview: 1,
      lastWroteAt: null,
      courses: [{ code: 'RES 202', required: 12, verified: 1 }],
    });
    expect(found?.courses[0]?.milestones.at(-1)).toEqual({
      name: 'staff_verification',
      required: 12,
      verified: 1,
    });
  });

  it('are late by the module that still has work to send', async () => {
    await sql(
      `UPDATE modules SET due_at = now() - interval '20 days' WHERE title = 'In the field'`,
    );
    expect((await roster())[0]).toMatchObject({
      health: 'at_risk',
      reasons: [{ kind: 'late', days: 20 }, { kind: 'old_requests' }],
    });
    await sql(`UPDATE modules SET due_at = now() + interval '60 days'`);
  });

  it('are seen by administrators and by the staff of the cohort, and nobody else', async () => {
    expect(await roster('admin')).toHaveLength(1);
    expect(await roster('course_lead')).toEqual([]);
    await read(`/students/${student}`, 'course_lead').expect(404);
    for (const path of ['/students', `/students/${student}`, '/analytics']) {
      await read(path, 'student').expect(403);
      await read(path, 'funder').expect(403);
    }
  });

  it('are not counted in a practice cohort', async () => {
    await sql('UPDATE cohorts SET is_sandbox = true');
    expect(await roster('admin')).toEqual([]);
    expect(await analytics('', 'admin')).toMatchObject({ answered: 0, courses: [] });
    await sql('UPDATE cohorts SET is_sandbox = false');
  });

  it('have a page with outcomes and what was decided, the newest first', async () => {
    const profile = (await read(`/students/${student}`).expect(200)).body as StudentProfile;
    expect(profile.outcomes.slice(0, 4).map(({ state }) => state)).toEqual([
      'verified',
      'revision_needed',
      'under_review',
      'empty',
    ]);
    expect(profile.history.map(({ kind, title, by }) => [kind, title, by])).toEqual([
      ['sent', 'Counts 1.3', null],
      ['verified', 'Counts 1.1', 'The reviewer'],
      ['sent', 'Counts 1.1', null],
      ['revision_requested', 'Counts 1.2', 'The reviewer'],
      ['sent', 'Counts 1.2', null],
    ]);
  });
});

describe('[FR-ANL-002] [FR-ANL-003] [FR-ANL-004] [FR-ANL-005] [FR-ANL-006] analytics', () => {
  it('average the time to the first answer, against the target', async () => {
    const found = await analytics();
    expect(found).toMatchObject({
      targetHours: 24,
      weekendsPaused: false,
      averageHours: 15,
      answered: 2,
      waiting: 1,
      files: 3,
      courses: [{ code: 'RES 202', students: 1, completed: 0, required: 12, verified: 1 }],
      reviewers: [{ fullName: 'The reviewer', averageHours: 15, waiting: 1, verified: 1 }],
    });
    expect(found.weeks).toHaveLength(8);
    expect(found.weeks.reduce((all, { answered }) => all + answered, 0)).toBe(2);
  });

  it('leave weekends out if the setting says so, and tell', async () => {
    await sql(`INSERT INTO settings (key, value) VALUES ('sla.pause_weekends', 'true')
               ON CONFLICT (key) DO UPDATE SET value = 'true'`);
    expect((await analytics()).weekendsPaused).toBe(true);
    await sql(`UPDATE settings SET value = 'false' WHERE key = 'sla.pause_weekends'`);
  });

  it('can be narrowed to a cohort, a course and some weeks', async () => {
    const [cohort] = await sql<{ id: string }>('SELECT id FROM cohorts');
    expect(await analytics(`?cohort=${cohort?.id ?? ''}&course=RES%20202`)).toMatchObject({
      answered: 2,
    });
    expect(await analytics('?course=RES%20101')).toMatchObject({ answered: 0, courses: [] });
    expect(await analytics(`?cohort=${student}`)).toMatchObject({ files: 0 });
    expect((await analytics('?weeks=1')).weeks).toHaveLength(1);
    await read('/analytics?weeks=0').expect(400);
  });

  it('show a reviewer nobody else, and all reviewers to who assigns reviews', async () => {
    await sql('UPDATE review_items SET assignee_id = $1 WHERE decision IS NULL', [
      userIdFor('course_lead'),
    ]);
    expect((await analytics()).reviewers).toHaveLength(1);
    expect((await analytics('', 'admin')).reviewers).toHaveLength(2);
  });
});

it('[J10] [FR-ANL-001] counts a class of 21 as 18 on track and 3 to talk to, and evidence as activity', async () => {
  const [cohort] = await sql<{ id: string }>(
    `INSERT INTO cohorts (id, name, starts_on)
     VALUES (gen_random_uuid(), 'Class of 21', now() - interval '60 days') RETURNING id`,
  );
  const id = cohort?.id ?? '';
  // The last three joined nine days ago and have done nothing since.
  await sql(
    `WITH people AS (
       INSERT INTO users (id, email, full_name)
       SELECT gen_random_uuid(), n || '@class.example.test', 'Student ' || n
         FROM generate_series(1, 21) AS n RETURNING id, email)
     INSERT INTO enrollments (id, user_id, cohort_id, course_version_id, created_at)
     SELECT gen_random_uuid(), p.id, $1, v.id,
            now() - CASE WHEN split_part(p.email, '@', 1)::int > 18 THEN interval '9 days'
                         ELSE interval '1 day' END
       FROM people p, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [id],
  );
  const everyone = async () =>
    (await roster('admin')).filter(({ fullName }) => fullName.startsWith('Student '));
  const counts = async () => {
    const found = (await everyone()).map(({ health }) => health);
    const count = (health: string) => found.filter((one) => one === health).length;
    return [count('on_track'), count('needs_conversation'), count('at_risk')];
  };
  expect(await counts()).toEqual([18, 3, 0]);

  const flagged = (await everyone()).filter(({ health }) => health !== 'on_track');
  expect(flagged.map(({ reasons }) => reasons)).toEqual(
    Array(3).fill([{ kind: 'quiet', days: 9 }]),
  );
  await sql(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       SELECT gen_random_uuid(), user_id, id, 'Counts', 'draft' FROM enrollments
        WHERE user_id = $1 RETURNING id)
     INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                    storage_key, state, sha256)
     SELECT id, id, 1, 'c.csv', 'csv', 1, 'test/' || id, 'ready', '' FROM made`,
    [flagged[0]?.id],
  );
  expect(await counts()).toEqual([19, 2, 0]);
});
