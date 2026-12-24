import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pulse, PulseCohorts } from '../src/home/pulse.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
const me = userIdFor('student');
const ERIC = '019b0000-0000-7000-8000-0000000000e1';
const OTHER_CLASS = '019b0000-0000-7000-8000-0000000000c2';
let cohort: string;

const call = (
  method: 'get' | 'put' | 'patch' | 'post' | 'delete',
  path: string,
  body?: object,
  role: Role = 'student',
) => {
  const agent = request(api.server);
  return agent[method](`/api/v1${path}`)
    .set({ 'x-test-role': role, 'x-csrf-token': TEST_CSRF, origin: APP_ORIGIN })
    .send(body);
};
const sql = async <T extends object>(text: string, values: unknown[] = []) =>
  (await api.database.admin.query<T>(text, values)).rows;
const pulse = async () => (await call('get', '/me/pulse').expect(200)).body as Pulse;
const share = (person: string, since: string) =>
  sql(
    `INSERT INTO user_prefs (user_id, pulse_opt_in, pulse_since) VALUES ($1, true, now() - $2::interval)
     ON CONFLICT (user_id) DO UPDATE SET pulse_opt_in = true, pulse_since = excluded.pulse_since`,
    [person, since],
  );

/** A student of a class with one outcome that was verified some time ago. */
async function addVerified(person: string, code: string, ago: string) {
  await sql(
    `WITH work AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status, verified_version)
       SELECT gen_random_uuid(), $1, id, 'Secret title', 'verified', 1 FROM enrollments
        WHERE user_id = $1 RETURNING id, enrollment_id),
     file AS (
       INSERT INTO artifact_versions
              (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
       SELECT gen_random_uuid(), id, 1, 'a.csv', 'csv', 3, id::text, 'ready', '1' FROM work),
     link AS (
       INSERT INTO evidence_links SELECT w.id, o.id FROM work w
         JOIN enrollments e ON e.id = w.enrollment_id
         JOIN modules m ON m.course_version_id = e.course_version_id
         JOIN outcomes o ON o.module_id = m.id AND o.code = $2)
     INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, submitted_at,
                               first_response_at, decided_at, decided_by, decision)
     SELECT gen_random_uuid(), enrollment_id, id, 1, now() - interval '40 days', now() - $3::interval,
            now() - $3::interval, $4, 'verified' FROM work`,
    [person, code, ago, userIdFor('reviewer')],
  );
}

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  cohort = (await sql<{ id: string }>('SELECT id FROM cohorts'))[0]?.id ?? '';
  for (const role of ['reviewer', 'course_lead', 'admin'] as const) {
    await sql(`INSERT INTO users (id, email, full_name) VALUES ($1, $2::text, $2::text)`, [
      userIdFor(role),
      role,
    ]);
  }
  await sql(
    `INSERT INTO users (id, email, full_name, status) VALUES ($1, 'a@example.test', 'Aline Uwase', 'active'),
       ($2, 'e@example.test', 'Eric Ndayisaba', 'active')`,
    [me, ERIC],
  );
  await sql(
    `INSERT INTO cohorts (id, name, starts_on) VALUES ($1, 'Another class', '2020-01-01')`,
    [OTHER_CLASS],
  );
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT u, u, $2, v.id FROM unnest($1::uuid[]) u, course_versions v
       JOIN courses c ON c.id = v.course_id WHERE c.code = 'RES 202'`,
    [[me, ERIC], cohort],
  );
  await sql(`INSERT INTO staff_cohorts VALUES ($1, $2, 'course_lead'), ($1, $3, 'reviewer')`, [
    userIdFor('course_lead'),
    cohort,
    OTHER_CLASS,
  ]);
  await addVerified(ERIC, '1.1', '2 days');
  await addVerified(ERIC, '1.2', '20 days');
  await addVerified(me, '1.1', '1 day');
});
afterAll(() => api.close());

describe('[FR-ENG-005] Pulse', () => {
  it('is opened by the course lead of a class, and nobody else', async () => {
    const list = async (role: Role) =>
      ((await call('get', '/pulse/cohorts', undefined, role).expect(200)).body as PulseCohorts)
        .cohorts;
    expect(await list('course_lead')).toEqual([{ id: cohort, name: 'Demo cohort', isOpen: false }]);
    expect(await list('admin')).toHaveLength(2);

    const open = (id: string, isOpen: boolean, role: Role) =>
      call('put', `/cohorts/${id}/pulse`, { isOpen }, role);
    await open(cohort, true, 'reviewer').expect(403);
    await open(OTHER_CLASS, true, 'course_lead').expect(404);
    await open(ERIC, true, 'admin').expect(404);
    await open(cohort, true, 'course_lead').expect(204);
    await open(cohort, true, 'course_lead').expect(204);
    expect((await list('course_lead'))[0]?.isOpen).toBe(true);
    expect(await sql(`SELECT action FROM audit_log WHERE action LIKE 'pulse.%'`)).toHaveLength(1);
  });

  it('shows nothing until both have said yes', async () => {
    await share(ERIC, '10 days');
    expect(await pulse()).toEqual({ isOpen: true, isOn: false, wins: [] });
    await call('patch', '/me', { pulse: true }).expect(204);
    await sql('UPDATE user_prefs SET pulse_opt_in = false WHERE user_id = $1', [ERIC]);
    expect(await pulse()).toEqual({ isOpen: true, isOn: true, wins: [] });
  });

  it('shows what was verified since, by first name, without the evidence', async () => {
    await share(ERIC, '10 days');
    const { wins } = await pulse();
    expect(wins).toEqual([
      expect.objectContaining({ firstName: 'Eric', isMine: false, cheers: null, isCheered: false }),
    ]);
    expect(JSON.stringify(wins)).not.toMatch(/Secret|Ndayisaba/);
    // Aline said yes a moment ago, and hers was verified yesterday.
    await share(me, '5 days');
    expect((await pulse()).wins.map(({ firstName }) => firstName)).toEqual(['Aline', 'Eric']);
  });

  it('takes cheers, which only the one who is cheered on can count', async () => {
    const [mine, his] = (await pulse()).wins;
    const cheer = (win: typeof his, cheers: boolean) =>
      call('put', '/me/pulse/cheers', {
        enrollmentId: win?.enrollmentId,
        outcomeId: win?.outcomeId,
        cheers,
      });
    await cheer(mine, true).expect(404);
    await cheer(his, true).expect(204);
    await cheer(his, true).expect(204);
    expect((await pulse()).wins[1]).toMatchObject({ isCheered: true, cheers: null });
    const { data } = (await call('post', `/users/${me}/export`, undefined, 'admin').expect(200))
      .body as { data: { cheers: unknown } };
    expect(data.cheers).toHaveLength(1);
    await sql(
      'INSERT INTO pulse_cheers (enrollment_id, outcome_id, cheerer_id) VALUES ($1, $2, $3)',
      [mine?.enrollmentId, mine?.outcomeId, ERIC],
    );
    expect((await pulse()).wins[0]).toMatchObject({ isMine: true, cheers: 1 });
    await cheer(his, false).expect(204);
    expect(await sql('SELECT 1 FROM pulse_cheers')).toHaveLength(1);
  });

  it('stays in the class, and goes when it is closed or somebody is erased', async () => {
    await sql('UPDATE enrollments SET cohort_id = $1 WHERE user_id = $2', [OTHER_CLASS, ERIC]);
    await sql('UPDATE cohorts SET pulse_open = true');
    expect((await pulse()).wins.map(({ firstName }) => firstName)).toEqual(['Aline']);
    await sql('UPDATE cohorts SET pulse_open = false');
    expect(await pulse()).toEqual({ isOpen: false, isOn: true, wins: [] });
    await call('get', '/me/pulse', undefined, 'reviewer').expect(403);
    await call('delete', `/users/${ERIC}`, undefined, 'admin').expect(204);
    expect(await sql('SELECT 1 FROM pulse_cheers')).toHaveLength(0);
  });
});
