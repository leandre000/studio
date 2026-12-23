/**
 * Fills a database of its own and runs a k6 scenario against the built API on this computer:
 *
 *   pnpm --filter @studio/e2e load classroom.js
 *
 * All clients come from one address, as in a classroom. DURATION sets how long (such as 30m).
 */
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { newToken, SESSION_COOKIE } from '../../apps/api/src/identity/tokens.ts';
import { API_PORT, APP_ORIGIN } from '../settings.ts';
import startApi from '../start-api.ts';

const STUDENTS = 60;
const REVIEWERS = 15;
const REVIEWS = 2_000;

/** People who are signed in already, each with the cookie that shows it. */
async function addPeople(database: Pool, role: string, count: number) {
  const people = Array.from({ length: count }, () => ({ id: crypto.randomUUID(), ...newToken() }));
  const ids = people.map(({ id }) => id);
  await database.query(
    `INSERT INTO users (id, email, full_name, status, mfa_enabled, mfa_secret_enc)
     SELECT id, id || '@example.test', 'Load ' || n, 'active', true, ''
       FROM unnest($1::uuid[]) WITH ORDINALITY AS p (id, n)`,
    [ids],
  );
  await database.query('INSERT INTO user_roles SELECT unnest($1::uuid[]), $2', [ids, role]);
  await database.query(
    `INSERT INTO sessions (id, user_id, token_hash, csrf_secret, mfa_at, expires_at)
     SELECT gen_random_uuid(), id, hash, hash, now(), now() + interval '6 hours'
       FROM unnest($1::uuid[], $2::bytea[]) AS s (id, hash)`,
    [ids, people.map(({ hash }) => hash)],
  );
  return people.map(({ id, token }) => ({ id, cookie: `${SESSION_COOKIE}=${token}` }));
}

async function fill(database: Pool) {
  const students = await addPeople(database, 'student', STUDENTS);
  const reviewers = await addPeople(database, 'reviewer', REVIEWERS);
  const cohort = crypto.randomUUID();
  const session = crypto.randomUUID();
  const exercise = crypto.randomUUID();
  await database.query(
    `INSERT INTO cohorts (id, name, starts_on) VALUES ($1, 'Load', '2027-01-11')`,
    [cohort],
  );
  await database.query(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) SELECT unnest($1::uuid[]), $2, 'reviewer'`,
    [reviewers.map(({ id }) => id), cohort],
  );
  await database.query(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), s.id, $2, v.id
       FROM unnest($1::uuid[]) AS s (id), course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [students.map(({ id }) => id), cohort],
  );
  await database.query(
    `WITH made AS (
       INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
       SELECT gen_random_uuid(), e.user_id, e.id, 'Plot counts ' || n, 'under_review'
         FROM generate_series(1, $2::int) AS n
         JOIN (SELECT *, row_number() OVER () AS at FROM enrollments WHERE cohort_id = $1) e
           ON e.at = n % $3 + 1
       RETURNING id, enrollment_id),
     files AS (
       INSERT INTO artifact_versions (id, artifact_id, version_no, file_name, file_type, size_bytes,
                                      storage_key, state, sha256)
       SELECT id, id, 1, 'counts.csv', 'csv', 1, 'load/' || id, 'ready', '' FROM made),
     links AS (
       INSERT INTO evidence_links
       SELECT made.id, o.id FROM made JOIN enrollments e ON e.id = made.enrollment_id
         JOIN modules m ON m.course_version_id = e.course_version_id
         JOIN outcomes o ON o.module_id = m.id WHERE o.code = '1.1')
     INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, note)
     SELECT gen_random_uuid(), enrollment_id, id, 1, '' FROM made`,
    [cohort, REVIEWS, STUDENTS],
  );
  await database.query(
    `INSERT INTO live_sessions (id, cohort_id, module_id, host_id, title, status, starts_at, started_at)
     SELECT $1, $2, id, $3, 'Load', 'live', now(), now() FROM modules WHERE title = 'In the field'`,
    [session, cohort, reviewers[0]?.id],
  );
  await database.query(
    `INSERT INTO exercises (id, session_id, title, prompt, opened_at)
     VALUES ($1, $2, 'Load', 'Write', now())`,
    [exercise, session],
  );
  await database.query('ANALYZE');
  return { students, reviewers, session, exercise };
}

const [scenario = 'classroom.js'] = process.argv.slice(2);
const stop = await startApi();
const folder = await mkdtemp(join(tmpdir(), 'studio-load-'));
const database = new Pool({ connectionString: process.env['DATABASE_URL_E2E_ADMIN'], max: 1 });
try {
  const filled = join(folder, 'filled.json');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- made just above
  await writeFile(filled, JSON.stringify(await fill(database)));
  const { status, error } = spawnSync('k6', ['run', join(import.meta.dirname, scenario)], {
    stdio: 'inherit',
    env: {
      ...process.env,
      FILLED: filled,
      API: `http://localhost:${API_PORT}/api/v1`,
      ORIGIN: APP_ORIGIN,
    },
  });
  if (error) throw error;
  process.exitCode = status ?? 1;
} finally {
  await database.end();
  await rm(folder, { recursive: true });
  await stop();
}
