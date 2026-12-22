import type { PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate, runSeed } from '../src/migrations.ts';
import { actAs, createTestDatabase, type Identity, type TestDatabase } from './database.ts';

const id = (n: number): string => `019b0000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const people = {
  aline: { id: id(1), roles: ['student'] },
  eric: { id: id(2), roles: ['student'] },
  reviewerA: { id: id(3), roles: ['reviewer'] },
  leadB: { id: id(4), roles: ['course_lead'] },
  admin: { id: id(5), roles: ['admin'] },
  funder: { id: id(6), roles: ['funder'] },
  unassigned: { id: id(7), roles: ['reviewer'] },
} satisfies Record<string, Identity>;
type Person = keyof typeof people;
const names = Object.keys(people) as Person[];

const cohortA = id(101);
const cohortB = id(102);

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.migratorUrl, 'up');
  await runSeed(db.migratorUrl, 'reference');

  // Aline is in cohort A with reviewerA. Eric is in cohort B with leadB.
  for (const name of names) {
    const { id: userId, roles } = people[name];
    await db.admin.query(
      `INSERT INTO users (id, email, full_name, password_hash) VALUES ($1, $2, $3, 'secret')`,
      [userId, `${name}@example.test`, name],
    );
    await db.admin.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2)', [
      userId,
      roles[0],
    ]);
    await db.admin.query(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_secret, expires_at)
       VALUES ($1, $1, $2, 'csrf', now() + interval '1 day')`,
      [userId, name],
    );
    await db.admin.query('INSERT INTO user_prefs (user_id) VALUES ($1)', [userId]);
    await db.admin.query(
      `INSERT INTO consents (id, user_id, kind, document_version)
       VALUES ($1, $1, 'privacy_notice', 'draft-1')`,
      [userId],
    );
  }
  await db.admin.query(
    `INSERT INTO cohorts (id, name, starts_on) VALUES ($1, 'A', '2027-01-11'), ($2, 'B', '2027-01-11')`,
    [cohortA, cohortB],
  );
  await db.admin.query(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role)
     VALUES ($1, $2, 'reviewer'), ($3, $4, 'course_lead')`,
    [people.reviewerA.id, cohortA, people.leadB.id, cohortB],
  );
  await db.admin.query(
    `INSERT INTO course_versions (id, course_id, version_no, status)
     SELECT ('019b0000-0000-7000-8000-00000000020' || n)::uuid, c.id, n, s
       FROM courses c, (VALUES (1, 'published'), (2, 'draft')) AS v (n, s)
      WHERE c.code = 'RES 101'`,
  );
  await db.admin.query(
    `INSERT INTO modules (id, course_version_id, position, title)
     SELECT id, id, 1, status FROM course_versions`,
  );
  await db.admin.query(
    `INSERT INTO outcomes (id, module_id, code, title, milestone)
     SELECT id, id, '1.1', title, 'methodology' FROM modules`,
  );
  await db.admin.query(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     VALUES ($1, $1, $2, $5), ($3, $3, $4, $5)`,
    [people.aline.id, cohortA, people.eric.id, cohortB, id(201)],
  );
  // Each has written in the one module.
  await db.admin.query(
    `INSERT INTO workbooks (id, enrollment_id, module_id, owner_id)
     SELECT id, id, $1, user_id FROM enrollments`,
    [id(201)],
  );
  await db.admin.query(
    `INSERT INTO workbook_sections (id, workbook_id, position, title)
     SELECT id, id, 1, 'Findings' FROM workbooks`,
  );
  await db.admin.query(
    `INSERT INTO workbook_versions (id, section_id, revision, content_md, word_count, saved_by)
     SELECT id, id, 1, '', 0, id FROM workbook_sections`,
  );
  await db.admin.query(`INSERT INTO audit_log (action) VALUES ('test.seeded')`);
  await db.admin.query(`INSERT INTO audit_ip SELECT id, '192.0.2.1' FROM audit_log`);
  await db.admin.query(
    `INSERT INTO email_outbox (id, user_id, template) VALUES ($1, $1, 'invitation')`,
    [people.aline.id],
  );
  await db.admin.query(
    `INSERT INTO invitations (id, user_id, token_hash, expires_at) VALUES ($1, $1, 'x', now())`,
    [people.aline.id],
  );
  await db.admin.query(`INSERT INTO ai_consents (user_id, scope) VALUES ($1, 'test')`, [
    people.aline.id,
  ]);
  await db.admin.query(
    `INSERT INTO service_principals (id, name, token_hash, created_by) VALUES ($1, 'test', 'x', $1)`,
    [people.admin.id],
  );
});
afterAll(() => db.drop());

const asPerson = <T>(name: Person, work: (client: PoolClient) => Promise<T>): Promise<T> =>
  actAs(db.app, people[name], work);

async function countRows(client: PoolClient, table: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
  return rows[0]?.n ?? 0;
}

const denied = /permission denied|row-level security/;

describe('every table', () => {
  it('[NFR-SEC-002] has row-level security enabled and forced', async () => {
    const { rows } = await db.admin.query(
      `SELECT relname FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
          AND relname <> 'schema_migrations'
          AND NOT (relrowsecurity AND relforcerowsecurity)`,
    );
    expect(rows).toEqual([]);
  });

  // Rows each person can read. A dash means the API role may not query the table at all.
  const visible: Record<string, Partial<Record<Person, number>> | '-'> = {
    ai_consents: { aline: 1 },
    audit_ip: { admin: 1 },
    audit_log: { admin: 1 },
    cohorts: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 2 },
    consents: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 7, funder: 1, unassigned: 1 },
    course_versions: {
      aline: 1,
      eric: 1,
      reviewerA: 1,
      leadB: 2,
      admin: 2,
      funder: 1,
      unassigned: 1,
    },
    courses: { aline: 6, eric: 6, reviewerA: 6, leadB: 6, admin: 6, funder: 6, unassigned: 6 },
    email_changes: '-',
    email_outbox: {},
    enrollments: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 2 },
    invitations: { admin: 1 },
    mfa_recovery_codes: '-',
    modules: { aline: 1, eric: 1, reviewerA: 1, leadB: 2, admin: 2, funder: 1, unassigned: 1 },
    outcomes: { aline: 1, eric: 1, reviewerA: 1, leadB: 2, admin: 2, funder: 1, unassigned: 1 },
    password_resets: '-',
    schema_migrations: '-',
    service_principals: { admin: 1 },
    sessions: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 7, funder: 1, unassigned: 1 },
    settings: {
      aline: 10,
      eric: 10,
      reviewerA: 10,
      leadB: 10,
      admin: 10,
      funder: 10,
      unassigned: 10,
    },
    staff_cohorts: { reviewerA: 1, leadB: 1, admin: 2 },
    user_prefs: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 1, funder: 1, unassigned: 1 },
    user_roles: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 7, funder: 1, unassigned: 1 },
    users: { aline: 1, eric: 1, reviewerA: 2, leadB: 2, admin: 7, funder: 1, unassigned: 1 },
    workbook_sections: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 2 },
    workbook_versions: { aline: 1, eric: 1 },
    workbooks: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 2 },
  };

  it('appears in the access table below', async () => {
    const { rows } = await db.admin.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    expect(rows.map((row) => row.tablename).sort()).toEqual(Object.keys(visible).sort());
  });

  it.each(Object.entries(visible))(
    '[FR-AUTH-011] %s shows only permitted rows',
    async (table, expected) => {
      for (const name of names) {
        const count = asPerson(name, (client) => countRows(client, table));
        if (expected === '-') await expect(count, name).rejects.toThrow(denied);
        else expect(await count, name).toBe(expected[name] ?? 0);
      }
    },
  );

  it('shows nothing but settings when nobody is signed in', async () => {
    for (const [table, expected] of Object.entries(visible)) {
      if (expected === '-' || table === 'settings') continue;
      expect(await actAs(db.app, null, (client) => countRows(client, table)), table).toBe(0);
    }
  });
});

describe('writing', () => {
  it('[FR-AUTH-006] stops people giving themselves a role or a cohort', async () => {
    for (const name of names.filter((name) => name !== 'admin')) {
      await expect(
        asPerson(name, (client) =>
          client.query(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin')`, [
            people[name].id,
          ]),
        ),
        name,
      ).rejects.toThrow(denied);
      await expect(
        asPerson(name, (client) =>
          client.query(
            `INSERT INTO staff_cohorts (staff_id, cohort_id, role) VALUES ($1, $2, 'course_lead')`,
            [people[name].id, cohortA],
          ),
        ),
        name,
      ).rejects.toThrow(denied);
    }
  });

  it('lets an administrator assign staff to a cohort', async () => {
    const added = await asPerson('admin', (client) =>
      client.query(
        `INSERT INTO staff_cohorts (staff_id, cohort_id, role) VALUES ($1, $2, 'reviewer')`,
        [people.unassigned.id, cohortA],
      ),
    );
    expect(added.rowCount).toBe(1);
  });

  it('lets people rename themselves but nobody they can merely see', async () => {
    const rename = (target: Person) => (client: PoolClient) =>
      client.query(`UPDATE users SET full_name = 'New name' WHERE id = $1`, [people[target].id]);
    expect((await asPerson('aline', rename('aline'))).rowCount).toBe(1);
    expect((await asPerson('aline', rename('eric'))).rowCount).toBe(0);
    expect((await asPerson('reviewerA', rename('aline'))).rowCount).toBe(0);
  });

  it('[NFR-SEC-002] keeps password hashes, secrets and tokens unreadable, even to administrators', async () => {
    for (const query of [
      'SELECT password_hash FROM users',
      'SELECT mfa_secret_enc FROM users',
      'SELECT token_hash FROM sessions',
      'SELECT csrf_secret FROM sessions',
      'SELECT token_hash FROM invitations',
      'SELECT token_hash FROM service_principals',
    ]) {
      await expect(
        asPerson('admin', (client) => client.query(query)),
        query,
      ).rejects.toThrow(denied);
    }
  });

  it('[FR-WBK-009] lets only the student change a workbook', async () => {
    const write = (client: PoolClient) =>
      client.query(`UPDATE workbook_sections SET content_md = 'x'`);
    for (const name of names) {
      const { rowCount } = await asPerson(name, write);
      expect(rowCount, name).toBe(name === 'aline' || name === 'eric' ? 1 : 0);
    }
    const open = (client: PoolClient) =>
      client.query(
        `INSERT INTO workbooks (id, enrollment_id, module_id, owner_id)
         VALUES (gen_random_uuid(), $1, $2, app_user_id())`,
        // Eric's place on the course, and a module of a version nobody is on.
        [people.eric.id, id(202)],
      );
    await expect(asPerson('aline', open)).rejects.toThrow(denied);
    await expect(asPerson('eric', open)).rejects.toThrow(denied);
  });

  it('[FR-WBK-003] never lets a recent or submitted version be deleted', async () => {
    const remove = (client: PoolClient) => client.query('DELETE FROM workbook_versions');
    expect((await asPerson('aline', remove)).rowCount).toBe(0);
    await db.admin.query(
      `UPDATE workbook_versions SET created_at = now() - interval '40 days',
         retained_reason = CASE WHEN saved_by = $1 THEN 'submitted' END`,
      [people.aline.id],
    );
    expect((await asPerson('aline', remove)).rowCount).toBe(0);
    expect((await asPerson('eric', remove)).rowCount).toBe(1);
  });

  it('lets people revoke only their own sessions', async () => {
    const revokeAll = await asPerson('aline', (client) =>
      client.query('UPDATE sessions SET revoked_at = now()'),
    );
    expect(revokeAll.rowCount).toBe(1);
  });
});

describe('[FR-ADM-005] the audit log', () => {
  const write = (actor: string | null) => (client: PoolClient) =>
    client.query(`INSERT INTO audit_log (actor_id, action) VALUES ($1, 'test.entry')`, [actor]);

  it('accepts entries only in the name of the person signed in', async () => {
    expect((await asPerson('aline', write(people.aline.id))).rowCount).toBe(1);
    expect((await actAs(db.app, null, write(null))).rowCount).toBe(1);
    await expect(asPerson('aline', write(people.eric.id))).rejects.toThrow(denied);
    await expect(asPerson('aline', write(null))).rejects.toThrow(denied);
  });

  it('cannot be changed or deleted through the API, even by an administrator', async () => {
    for (const query of [`UPDATE audit_log SET action = 'x'`, 'DELETE FROM audit_log']) {
      await expect(asPerson('admin', (client) => client.query(query))).rejects.toThrow(denied);
    }
  });

  it('[FR-ADM-007] lets the erasure job delete addresses but keeps the entries', async () => {
    const remove = (client: PoolClient) => client.query('DELETE FROM audit_ip');
    const system: Identity = { id: people.admin.id, roles: ['system'] };
    expect((await actAs(db.app, system, remove)).rowCount).toBe(1);
    expect((await asPerson('admin', remove)).rowCount).toBe(0);
  });
});

describe('the reserved AI tables', () => {
  it('[FR-AIR-001] cannot be written to by anyone', async () => {
    for (const query of [
      `INSERT INTO ai_consents (user_id, scope) SELECT app_user_id(), 'x'`,
      `INSERT INTO service_principals (id, name, token_hash, created_by)
       SELECT gen_random_uuid(), 'x', 'y', app_user_id()`,
    ]) {
      await expect(asPerson('admin', (client) => client.query(query))).rejects.toThrow(denied);
    }
  });
});
