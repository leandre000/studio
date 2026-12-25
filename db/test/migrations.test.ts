import { Client } from 'pg';
import { COURSE_CODES, MILESTONES, ROLES } from '@studio/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { keepForRealPeople, migrate, runSeed } from '../src/migrations.ts';
import { createTestDatabase, type TestDatabase } from './database.ts';

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
});
afterAll(() => db.drop());

/** Everything the migrations create, as text, so two states can be compared. */
async function describeSchema(): Promise<string[]> {
  const { rows } = await db.admin.query<{ line: string }>(`
    SELECT format('column %s.%s %s %s %s', table_name, column_name, data_type, is_nullable,
                  column_default) AS line
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL
    SELECT format('constraint %s %s', conrelid::regclass, pg_get_constraintdef(oid))
      FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    UNION ALL
    SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL
    SELECT format('policy %s %s %s %s %s', tablename, policyname, cmd, qual, with_check)
      FROM pg_policies WHERE schemaname = 'public'
    UNION ALL
    SELECT format('function %s %s', p.oid::regprocedure, p.proacl) FROM pg_proc p
      WHERE pronamespace = 'public'::regnamespace
    UNION ALL
    SELECT format('grant %s %s %s', table_name, grantee, privilege_type)
      FROM information_schema.table_privileges WHERE table_schema = 'public'
    ORDER BY line`);
  return rows.map((row) => row.line);
}

/** Every migration runs three times, and there are more of them with every version. */
const MIGRATING_MS = 30_000;

it(
  '[NFR-MNT-002] migrates up, down and up again to the same schema',
  async () => {
    const applied = await migrate(db.migratorUrl, 'up');
    expect(applied.length).toBeGreaterThan(0);
    const first = await describeSchema();

    await migrate(db.migratorUrl, 'down', applied.length);
    const { rows } = await db.admin.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
    );
    expect(rows).toEqual([]);

    await migrate(db.migratorUrl, 'up');
    expect(await describeSchema()).toEqual(first);
  },
  MIGRATING_MS,
);

it('seeds the six courses, and seeding again keeps changed settings', async () => {
  await runSeed(db.migratorUrl, 'reference');
  await db.admin.query(`UPDATE settings SET value = '80' WHERE key = 'resources.max_mb_staff'`);
  await runSeed(db.migratorUrl, 'reference');

  const courses = await db.admin.query<{ code: string }>(
    'SELECT code FROM courses ORDER BY sequence_no',
  );
  expect(courses.rows.map((row) => row.code)).toEqual([...COURSE_CODES]);
  const setting = await db.admin.query<{ value: number }>(
    `SELECT value FROM settings WHERE key = 'resources.max_mb_staff'`,
  );
  expect(setting.rows[0]?.value).toBe(80);
});

it('[FR-AIR-002] starts with AI off', async () => {
  const { rows } = await db.admin.query(
    `SELECT value FROM settings WHERE key IN ('ai.enabled', 'ai.capabilities') ORDER BY key`,
  );
  expect(rows).toEqual([{ value: {} }, { value: false }]);
});

it.each([
  ['user_roles', 'role', ROLES],
  ['outcomes', 'milestone', MILESTONES],
])('uses the shared values for %s.%s', async (table, column, values) => {
  const { rows } = await db.admin.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = $1::regclass AND contype = 'c' AND conname = $2`,
    [table, `${table}_${column}_check`],
  );
  const allowed = [...(rows[0]?.definition ?? '').matchAll(/'([a-z_]+)'/g)].map(
    (match) => match[1],
  );
  expect(allowed).toEqual([...values]);
});

it('a database for real people takes no made-up ones', async () => {
  const real = await createTestDatabase();
  try {
    await migrate(real.migratorUrl, 'up');
    await runSeed(real.migratorUrl, 'reference');
    await keepForRealPeople(real.adminUrl);
    // Every deployment does this again.
    await keepForRealPeople(real.adminUrl);
    await runSeed(real.migratorUrl, 'reference');
    await expect(runSeed(real.migratorUrl, 'demo-people')).rejects.toThrow('Real people');
  } finally {
    await real.drop();
  }
  const made = await createTestDatabase();
  try {
    await migrate(made.migratorUrl, 'up');
    for (const name of ['reference', 'demo', 'demo-people'] as const)
      await runSeed(made.migratorUrl, name);
    await expect(keepForRealPeople(made.adminUrl)).rejects.toThrow('made-up people');
    // The test site takes them away on every deployment, with their cohort.
    for (let time = 0; time < 2; time++) await runSeed(made.migratorUrl, 'no-demo');
    const client = new Client({ connectionString: made.adminUrl });
    await client.connect();
    const { rows } = await client.query(
      `SELECT (SELECT count(*)::int FROM users WHERE deleted_at IS NULL) AS people,
              (SELECT count(*)::int FROM cohorts) AS cohorts,
              (SELECT count(*)::int FROM artifacts) AS evidence,
              (SELECT count(*)::int FROM course_versions) AS courses,
              (SELECT count(*)::int FROM learning_tracks) AS tracks,
              (SELECT count(*)::int FROM courses) AS names`,
    );
    await client.end();
    expect(rows).toEqual([{ people: 0, cohorts: 0, evidence: 0, courses: 0, tracks: 0, names: 6 }]);
  } finally {
    await made.drop();
  }
}, 30_000);
