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
const badFile = id(301);
const secondSection = id(302);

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
    `INSERT INTO workbook_sections (id, workbook_id, position, title) VALUES ($1, $2, 2, 'Methods')`,
    [secondSection, people.eric.id],
  );
  await db.admin.query('INSERT INTO section_reviewers VALUES ($1, $2, $3)', [
    secondSection,
    people.unassigned.id,
    people.leadB.id,
  ]);
  await db.admin.query(
    `INSERT INTO workbook_versions (id, section_id, revision, content_md, word_count, saved_by)
     SELECT id, id, 1, '', 0, id FROM workbook_sections WHERE position = 1`,
  );
  // Each has one piece of evidence that passed its check, and Aline one that did not.
  await db.admin.query(
    `INSERT INTO artifacts (id, owner_id, enrollment_id, title, status)
     SELECT id, user_id, id, 'Plot counts', 'draft' FROM enrollments
     UNION ALL SELECT $1, $2, $2, 'Bad file', 'quarantined'`,
    [badFile, people.aline.id],
  );
  await db.admin.query(
    `INSERT INTO artifact_versions
       (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
     SELECT id, id, 1, 'a.csv', 'csv', 1, id,
            CASE status WHEN 'draft' THEN 'ready' ELSE 'rejected' END, '' FROM artifacts`,
  );
  await db.admin.query('INSERT INTO evidence_links SELECT id, $1 FROM artifacts', [id(201)]);
  // Aline sent hers for review. Somebody from outside her cohort was given it.
  await db.admin.query(
    `INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, assignee_id)
     VALUES ($1, $1, $1, 1, $2)`,
    [people.aline.id, people.leadB.id],
  );
  await db.admin.query(
    `INSERT INTO comments (id, artifact_id, author_id, kind, body)
     VALUES ($1, $2, $1, 'revision_prompt', 'Add a scale bar')`,
    [people.reviewerA.id, people.aline.id],
  );
  // One beside the text of her workbook as well. LeadB, who has only the evidence, sees nothing of it.
  await db.admin.query(
    `INSERT INTO comments (id, section_id, author_id, quote, body)
     VALUES ($1, $1, $2, 'ten plots', 'How were they picked?')`,
    [people.aline.id, people.reviewerA.id],
  );
  await db.admin.query(
    `INSERT INTO notifications (id, user_id, kind, artifact_id) VALUES ($1, $1, 'new_feedback', $1)`,
    [people.aline.id],
  );
  await db.admin.query(
    'INSERT INTO notification_prefs (user_id, feedback_email) VALUES ($1, false)',
    [people.aline.id],
  );
  await db.admin.query(
    `INSERT INTO engagement_weeks (user_id, week_start) VALUES ($1, '2026-11-16')`,
    [people.aline.id],
  );
  await db.admin.query(`INSERT INTO achievements VALUES ($1, 'first_500_words')`, [
    people.aline.id,
  ]);
  await db.admin.query(
    `INSERT INTO sources (id, owner_id, authors, title) VALUES ($1, $1, '{"Keza, D."}', 'Wetlands')`,
    [people.aline.id],
  );
  // A reviewer gave the module one file that is ready, and one that is still on its way.
  await db.admin.query(
    `INSERT INTO teaching_resources (id, uploader_id, module_id, title, kind, file_name, file_type,
                                     size_bytes, storage_key, state, sha256)
     VALUES ($1, $1, $2, 'Slides', 'slides', 'a.pdf', 'pdf', 1, 'a', 'ready', ''),
            ($2, $1, $2, 'Later', 'slides', 'b.pdf', 'pdf', 1, 'b', 'uploading', NULL)`,
    [people.reviewerA.id, id(201)],
  );
  // Aline shares in a session of cohort A, and is on the class screen.
  await db.admin.query(
    `INSERT INTO live_sessions (id, cohort_id, module_id, host_id, title, starts_at, status)
     VALUES ($1, $2, $3, $1, 'Methods', now(), 'live')`,
    [people.reviewerA.id, cohortA, id(201)],
  );
  await db.admin.query('INSERT INTO live_session_resources VALUES ($1, $1)', [people.reviewerA.id]);
  await db.admin.query(
    `INSERT INTO live_participants (session_id, user_id, number, share_consent_at, sharing)
     VALUES ($1, $2, 1, now(), true)`,
    [people.reviewerA.id, people.aline.id],
  );
  await db.admin.query(
    `INSERT INTO exercises (id, session_id, title, prompt, opened_at)
     VALUES ($1, $1, 'Plots', 'Describe your plots', now()), ($2, $1, 'Later', 'Not yet', NULL)`,
    [people.reviewerA.id, badFile],
  );
  await db.admin.query('INSERT INTO exercise_responses VALUES ($1, $2, $2)', [
    people.reviewerA.id,
    people.aline.id,
  ]);
  await db.admin.query(
    `INSERT INTO projection_tokens (id, session_id, created_by) VALUES ($1, $1, $1)`,
    [people.reviewerA.id],
  );
  await db.admin.query(`UPDATE live_sessions SET screen = 'spotlight', spotlight_user_id = $1`, [
    people.aline.id,
  ]);
  await db.admin.query('INSERT INTO live_frames VALUES ($1, $2, $3)', [
    people.reviewerA.id,
    people.aline.id,
    'Ten plots',
  ]);
  await db.admin.query('INSERT INTO learning_tracks (id, created_by) VALUES ($1, $1)', [
    people.leadB.id,
  ]);
  await db.admin.query(
    `INSERT INTO learning_versions (id, track_id, version_no, status, content, published_at)
     VALUES (gen_random_uuid(), $1, 1, 'published', '{"lessons": []}', now()),
            (gen_random_uuid(), $1, 2, 'draft', '{"lessons": []}', NULL)`,
    [people.leadB.id],
  );
  await db.admin.query('INSERT INTO lesson_progress VALUES ($1, $2, $2)', [
    people.reviewerA.id,
    people.leadB.id,
  ]);
  await db.admin.query('INSERT INTO quiz_attempts VALUES ($1, $1, $2, $2, 0, true)', [
    people.reviewerA.id,
    people.leadB.id,
  ]);
  // Aline's paper waits for approval. Her portfolio shows one piece of evidence.
  await db.admin.query(
    `INSERT INTO publications (id, author_id, enrollment_id, title, content, status)
     VALUES ($1, $1, $1, 'Wetlands', '{}', 'pending_approval')`,
    [people.aline.id],
  );
  await db.admin.query(
    `INSERT INTO adoptions (id, publication_id, kind, title, adopted_on, recorded_by)
     VALUES ($1, $1, 'research_brief', 'Brief 4', '2027-03-02', $1)`,
    [people.aline.id],
  );
  await db.admin.query('INSERT INTO portfolios (id, student_id, slug) VALUES ($1, $1, $2)', [
    people.aline.id,
    'green-river-1',
  ]);
  await db.admin.query('INSERT INTO portfolio_items VALUES ($1, $1)', [people.aline.id]);
  // One report about everybody, released to the funder, and one about cohort B.
  await db.admin.query(
    `INSERT INTO reports (id, title, cohort_id, starts_on, ends_on, created_by, pdf_key, csv_key)
     VALUES ($1, 'All', NULL, '2026-01-01', '2026-02-01', $1, 'a', 'a'),
            ($2, 'B', $3, '2026-01-01', '2026-02-01', $2, 'b', 'b')`,
    [people.admin.id, people.leadB.id, cohortB],
  );
  await db.admin.query(
    'INSERT INTO report_releases (report_id, funder_id, released_by) VALUES ($1, $2, $1)',
    [people.admin.id, people.funder.id],
  );
  await db.admin.query(`INSERT INTO celebrations VALUES ($1, 'achievement:first_500_words')`, [
    people.aline.id,
  ]);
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
    // A file that did not pass its check is for its owner alone (FR-EVD-005).
    artifact_versions: { aline: 2, eric: 1, reviewerA: 1, leadB: 2, admin: 2 },
    // LeadB was given one of Aline's to review: that one, and who she is (FR-AUTH-011).
    artifacts: { aline: 2, eric: 1, reviewerA: 1, leadB: 2, admin: 2 },
    audit_ip: { admin: 1 },
    audit_log: { admin: 1 },
    cohorts: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 2 },
    comments: { aline: 2, reviewerA: 2, leadB: 1, admin: 2 },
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
    enrollments: { aline: 1, eric: 1, reviewerA: 1, leadB: 2, admin: 2, unassigned: 1 },
    // Not even an administrator sees how much somebody writes, or what they earned (FR-ENG-009).
    engagement_weeks: { aline: 1 },
    achievements: { aline: 1 },
    celebrations: { aline: 1 },
    files_to_remove: {},
    evidence_links: { aline: 2, eric: 1, reviewerA: 1, leadB: 2, admin: 2 },
    invitations: { admin: 1 },
    // Students see an exercise once it is open. What the class screen shows is read as `system`.
    exercises: { aline: 1, reviewerA: 2, admin: 2 },
    exercise_responses: { aline: 1, reviewerA: 1, admin: 1 },
    // Lessons are for staff, drafts for their author, and how somebody learns for them alone
    // (FR-SLS-001, FR-SLS-003).
    learning_tracks: { reviewerA: 1, leadB: 1, admin: 1, unassigned: 1 },
    learning_versions: { reviewerA: 1, leadB: 2, admin: 2, unassigned: 1 },
    lesson_progress: { reviewerA: 1 },
    // Only its functions, which show it to students who said yes (FR-ENG-005).
    pulse_cheers: '-',
    quiz_attempts: { reviewerA: 1 },
    live_frames: { aline: 1 },
    live_participants: { aline: 1, reviewerA: 1, admin: 1 },
    live_session_resources: { aline: 1, reviewerA: 1, admin: 1 },
    live_sessions: { aline: 1, reviewerA: 1, admin: 1 },
    mfa_recovery_codes: '-',
    modules: { aline: 1, eric: 1, reviewerA: 1, leadB: 2, admin: 2, funder: 1, unassigned: 1 },
    // Nobody reads what somebody else was told, or what they chose.
    notifications: { aline: 1 },
    notification_prefs: { aline: 1 },
    outcomes: { aline: 1, eric: 1, reviewerA: 1, leadB: 2, admin: 2, funder: 1, unassigned: 1 },
    password_resets: '-',
    // A reviewer has no part in papers, and LeadB leads another cohort (FR-PUB-003).
    publications: { aline: 1, admin: 1 },
    adoptions: { aline: 1, admin: 1 },
    portfolios: { aline: 1, admin: 1 },
    portfolio_items: { aline: 1, admin: 1 },
    // A funder sees what was released to them, and nothing else (FR-PUB-008).
    reports: { leadB: 1, admin: 2, funder: 1 },
    report_releases: { admin: 1, funder: 1 },
    projection_tokens: { reviewerA: 1, admin: 1 },
    review_items: { aline: 1, reviewerA: 1, leadB: 1, admin: 1 },
    schema_migrations: '-',
    // Eric's section was given to somebody without a cohort. His course lead sees that.
    section_reviewers: { leadB: 1, admin: 1, unassigned: 1 },
    sources: { aline: 1 },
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
    // Not for people outside the course, such as funders (FR-EVD-012).
    teaching_resources: { aline: 1, eric: 1, reviewerA: 2, leadB: 1, admin: 2, unassigned: 1 },
    user_prefs: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 1, funder: 1, unassigned: 1 },
    user_roles: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 7, funder: 1, unassigned: 1 },
    users: { aline: 1, eric: 1, reviewerA: 2, leadB: 3, admin: 7, funder: 1, unassigned: 2 },
    workbook_sections: { aline: 1, eric: 2, reviewerA: 1, leadB: 2, admin: 3, unassigned: 1 },
    workbook_versions: { aline: 1, eric: 1 },
    workbooks: { aline: 1, eric: 1, reviewerA: 1, leadB: 1, admin: 2, unassigned: 1 },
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
      expect(rowCount, name).toBe({ aline: 1, eric: 2 }[name as string] ?? 0);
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

  it('[FR-EVD-007] lets students describe and submit evidence, but not decide about it', async () => {
    const set = (change: string) => (client: PoolClient) =>
      client.query(`UPDATE artifacts SET ${change} WHERE status <> 'quarantined'`);
    for (const name of names) {
      const renamed = asPerson(name, set(`title = 'Counts'`));
      // They may open a draft to classmates, so it is not hidden from them, only refused.
      if (name === 'admin' || name === 'leadB')
        await expect(renamed).rejects.toThrow(/only decide/);
      else expect((await renamed).rowCount, name).toBe(name === 'aline' || name === 'eric' ? 1 : 0);
    }
    for (const change of [
      `status = 'verified'`,
      `status = 'peer_reviewed'`,
      'current_version = 2',
      'verified_version = 1',
    ]) {
      await expect(asPerson('aline', set(change)), change).rejects.toThrow(/decide about/);
    }
    await expect(asPerson('aline', set('peer_review_enabled = true'))).rejects.toThrow(
      /decide about/,
    );
    await expect(
      asPerson('aline', (client) =>
        client.query(`UPDATE artifacts SET status = 'draft' WHERE id = $1`, [badFile]),
      ),
    ).rejects.toThrow(/decide about/);
    expect((await asPerson('aline', set(`status = 'under_review'`))).rowCount).toBe(1);
    await expect(
      asPerson('aline', async (client) => {
        await set(`status = 'under_review'`)(client);
        await set('deleted_at = now()')(client);
      }),
    ).rejects.toThrow(/decide about/);
  });

  it('[FR-NTF-001] tells others only about evidence that the sender can see', async () => {
    const tell = (to: Person, about: string) => (client: PoolClient) =>
      client.query(
        `INSERT INTO notifications (id, user_id, kind, artifact_id)
         VALUES (gen_random_uuid(), $1, 'new_feedback', $2)`,
        [people[to].id, about],
      );
    const { id: work } = people.aline;
    expect((await asPerson('reviewerA', tell('aline', work))).rowCount).toBe(1);
    await expect(asPerson('eric', tell('aline', work))).rejects.toThrow(denied);
    await expect(asPerson('aline', tell('aline', work))).rejects.toThrow(denied);

    const read = (client: PoolClient) => client.query('UPDATE notifications SET read_at = now()');
    expect((await asPerson('aline', read)).rowCount).toBe(1);
    expect((await asPerson('admin', read)).rowCount).toBe(0);
    await expect(
      asPerson('aline', (client) => client.query(`UPDATE notifications SET kind = 'new_feedback'`)),
    ).rejects.toThrow(denied);
  });

  it('[FR-NTF-001] lets nobody but the clock see who should answer', async () => {
    for (const name of ['aline', 'leadB', 'admin'] as const) {
      for (const query of [
        'SELECT * FROM claim_due_reviews(now())',
        `SELECT * FROM claim_summaries('2030-01-01 12:00+02', now(), now())`,
      ]) {
        expect((await asPerson(name, (client) => client.query(query))).rowCount, query).toBe(0);
      }
    }
  });

  it('[FR-REV-003] [FR-REV-005] lets staff decide about evidence in review, and nothing else', async () => {
    const run = (query: string) => (client: PoolClient) => client.query(query);
    const own = `id = '${people.aline.id}'`;
    const verify = `UPDATE artifacts SET status = 'verified', verified_version = 1 WHERE ${own}`;
    // Only while it waits for them.
    expect((await asPerson('reviewerA', run(verify))).rowCount).toBe(0);
    await db.admin.query(`UPDATE artifacts SET status = 'under_review' WHERE ${own}`);
    for (const name of names) {
      const mayDecide = ['reviewerA', 'leadB', 'admin'].includes(name);
      const decided = asPerson(name, run(verify));
      if (name === 'aline') await expect(decided).rejects.toThrow(/only the check and staff/);
      else expect((await decided).rowCount, name).toBe(mayDecide ? 1 : 0);
    }
    for (const change of [
      `status = 'verified'`,
      `status = 'revision_needed', verified_version = 1`,
      `status = 'verified', verified_version = 1, title = 'Better'`,
      `title = 'Better'`,
    ]) {
      await expect(
        asPerson('reviewerA', run(`UPDATE artifacts SET ${change} WHERE ${own}`)),
        change,
      ).rejects.toThrow(/staff only decide|row-level security/);
    }
    const give = `UPDATE review_items SET assignee_id = '${people.unassigned.id}'`;
    // LeadB leads another cohort, so having it to review is not enough.
    for (const name of ['reviewerA', 'leadB'] as const) {
      await expect(asPerson(name, run(give)), name).rejects.toThrow(/who reviews/);
    }
    expect((await asPerson('admin', run(give))).rowCount).toBe(1);
    expect((await asPerson('aline', run(give))).rowCount).toBe(0);
    // A change that looks at nothing reaches nobody else's work either.
    const all = `UPDATE artifacts SET status = 'revision_needed'`;
    expect((await asPerson('unassigned', run(all))).rowCount).toBe(0);

    const say = (kind: string) =>
      `INSERT INTO comments (id, artifact_id, author_id, kind, body)
       VALUES (gen_random_uuid(), '${people.aline.id}', app_user_id(), '${kind}', 'Hello')`;
    await expect(asPerson('aline', run(say('revision_prompt')))).rejects.toThrow(denied);
    await expect(asPerson('eric', run(say('comment')))).rejects.toThrow(denied);
    expect((await asPerson('aline', run(say('comment')))).rowCount).toBe(1);
    await expect(asPerson('aline', run(`UPDATE comments SET state = 'resolved'`))).rejects.toThrow(
      denied,
    );
    await db.admin.query(`UPDATE artifacts SET status = 'draft' WHERE ${own}`);
  });

  it('[FR-WBK-009] [FR-FDB-004] lets staff of the cohort comment, and the student answer', async () => {
    const run = (query: string) => (client: PoolClient) => client.query(query);
    const section = people.aline.id;
    const say = (parent: string) =>
      `INSERT INTO comments (id, section_id, author_id, parent_id, body)
       VALUES (gen_random_uuid(), '${section}', app_user_id(), ${parent}, 'Hello')`;
    const answer = say(`'${section}'`);
    // Administrators read, and do not comment (TDB 5.3).
    for (const name of names) {
      const begun = asPerson(name, run(say('NULL')));
      if (name === 'reviewerA') expect((await begun).rowCount).toBe(1);
      else await expect(begun, name).rejects.toThrow(denied);
      const answered = asPerson(name, run(answer));
      if (name === 'reviewerA' || name === 'aline') expect((await answered).rowCount).toBe(1);
      else await expect(answered, name).rejects.toThrow(denied);
    }

    const set = (state: string) =>
      run(`UPDATE comments SET state = '${state}' WHERE id = '${section}'`);
    expect((await asPerson('aline', set('addressed'))).rowCount).toBe(1);
    await expect(asPerson('aline', set('resolved'))).rejects.toThrow(denied);
    expect((await asPerson('reviewerA', set('resolved'))).rowCount).toBe(1);
    await expect(asPerson('reviewerA', set('addressed'))).rejects.toThrow(denied);
    for (const name of ['eric', 'leadB', 'admin'] as const) {
      expect((await asPerson(name, set('resolved'))).rowCount, name).toBe(0);
    }
    await db.admin.query(`UPDATE comments SET state = 'resolved' WHERE id = $1`, [section]);
    // Only staff open it again.
    expect((await asPerson('aline', set('addressed'))).rowCount).toBe(0);
    await db.admin.query(`UPDATE comments SET state = 'open' WHERE id = $1`, [section]);

    const tell = (to: Person) =>
      run(`INSERT INTO notifications (id, user_id, kind, section_id)
           VALUES (gen_random_uuid(), '${people[to].id}', 'new_feedback', '${section}')`);
    expect((await asPerson('reviewerA', tell('aline'))).rowCount).toBe(1);
    expect((await asPerson('aline', tell('reviewerA'))).rowCount).toBe(1);
    await expect(asPerson('eric', tell('aline'))).rejects.toThrow(denied);
  });

  it('[FR-WBK-009] lets only the course lead give a section to somebody', async () => {
    const run = (query: string) => (client: PoolClient) => client.query(query);
    const give = (section: string) =>
      `INSERT INTO section_reviewers
       VALUES ('${section}', '${people.reviewerA.id}', app_user_id())`;
    for (const name of names) {
      const given = asPerson(name, run(give(people.eric.id)));
      if (name === 'leadB' || name === 'admin') expect((await given).rowCount, name).toBe(1);
      else await expect(given, name).rejects.toThrow(denied);
    }
    await expect(asPerson('leadB', run(give(people.aline.id)))).rejects.toThrow(denied);
    const take = 'DELETE FROM section_reviewers';
    expect((await asPerson('unassigned', run(take))).rowCount).toBe(0);
    expect((await asPerson('leadB', run(take))).rowCount).toBe(1);

    const say = (section: string) =>
      `INSERT INTO comments (id, section_id, author_id, body)
       VALUES (gen_random_uuid(), '${section}', app_user_id(), 'Hello')`;
    expect((await asPerson('unassigned', run(say(secondSection)))).rowCount).toBe(1);
    await expect(asPerson('unassigned', run(say(people.eric.id)))).rejects.toThrow(denied);
  });

  it('[J19] [FR-LIV-005] shows on the class screen only what a student shares', async () => {
    const run = (query: string) => (client: PoolClient) => client.query(query);
    const session = people.reviewerA.id;
    const show = (who: Person) =>
      `UPDATE live_sessions SET screen = 'spotlight', spotlight_user_id = '${people[who].id}'`;
    for (const name of names) {
      const { rowCount } = await asPerson(name, run(`UPDATE live_sessions SET slide = 2`));
      expect(rowCount, name).toBe(name === 'reviewerA' || name === 'admin' ? 1 : 0);
    }
    await expect(asPerson('reviewerA', run(show('eric')))).rejects.toThrow(/only somebody who/);
    const send = `INSERT INTO live_frames VALUES ('${session}', app_user_id(), 'New')
                  ON CONFLICT (session_id) DO UPDATE SET content_md = 'New'`;
    expect((await asPerson('aline', run(send))).rowCount).toBe(1);
    for (const name of names.filter((one) => one !== 'aline')) {
      await expect(asPerson(name, run(send)), name).rejects.toThrow(denied);
    }
    const afterStop = await asPerson('aline', async (client) => {
      await client.query('UPDATE live_participants SET sharing = false');
      const { rows } = await client.query<object>(
        `SELECT screen, spotlight_user_id, (SELECT count(*)::int FROM live_frames) AS frames
           FROM live_sessions`,
      );
      await expect(client.query(send)).rejects.toThrow(denied);
      return rows;
    });
    expect(afterStop).toEqual([{ screen: 'blank', spotlight_user_id: null, frames: 0 }]);

    const join = `SELECT join_live_session('${session}') AS joined`;
    for (const name of names) {
      const { rows } = await asPerson(name, run(join));
      expect(rows, name).toEqual([{ joined: name === 'aline' }]);
    }
    const spotlight = `SELECT number, first_name, content_md FROM live_spotlight('${session}')`;
    const system = { id: '', roles: ['system'] } satisfies Identity;
    expect((await asPerson('reviewerA', run(spotlight))).rows).toEqual([]);
    await db.admin.query(`UPDATE users SET status = 'active' WHERE id = $1`, [people.aline.id]);
    expect((await actAs(db.app, system, run(spotlight))).rows).toEqual([
      { number: 1, first_name: null, content_md: 'Ten plots' },
    ]);
    const progress = `SELECT * FROM live_progress('${session}')`;
    expect((await asPerson('eric', run(progress))).rows).toEqual([]);
    expect((await asPerson('reviewerA', run(progress))).rows).toEqual([
      { user_id: people.aline.id, progress: 'not_started' },
    ]);
  });

  it('[FR-LIV-012] ends every code and all sharing together with the session', async () => {
    const left = await asPerson('reviewerA', async (client) => {
      await client.query(`UPDATE live_sessions SET status = 'ended'`);
      const { rows } = await client.query<object>(
        `SELECT s.screen, p.sharing, t.revoked_at IS NOT NULL AS revoked,
                (SELECT count(*)::int FROM exercises WHERE closed_at IS NOT NULL) AS closed
           FROM live_sessions s, live_participants p, projection_tokens t`,
      );
      await expect(client.query(`UPDATE live_sessions SET status = 'live'`)).rejects.toThrow(
        /is over/,
      );
      return rows;
    });
    expect(left).toEqual([{ screen: 'blank', sharing: false, revoked: true, closed: 1 }]);
  });

  it('[J26] [FR-FDB-005] opens a draft to classmates only while the course lead says so', async () => {
    const run = (query: string) => (client: PoolClient) => client.query(query);
    const draft = `id = '${people.eric.id}'`;
    const open = (isOpen: boolean) =>
      `UPDATE artifacts SET peer_review_enabled = ${isOpen} WHERE ${draft}`;
    for (const name of names) {
      const { rowCount } = await asPerson(name, run(open(true))).catch(() => ({ rowCount: 0 }));
      expect(rowCount, name).toBe(name === 'leadB' || name === 'admin' ? 1 : 0);
    }
    const say = (kind: string) =>
      `INSERT INTO comments (id, artifact_id, author_id, kind, body)
       VALUES (gen_random_uuid(), '${people.eric.id}', app_user_id(), '${kind}', 'Hello')`;
    const mark = `UPDATE artifacts SET status = 'peer_reviewed' WHERE ${draft}`;
    // Aline becomes his classmate for a moment.
    await db.admin.query(`UPDATE enrollments SET cohort_id = $1 WHERE user_id = $2`, [
      cohortB,
      people.aline.id,
    ]);
    await expect(asPerson('aline', run(say('peer_feedback')))).rejects.toThrow(denied);
    expect((await asPerson('aline', run(mark))).rowCount).toBe(0);
    await db.admin.query(open(true));
    await db.admin.query(say('comment').replace('app_user_id()', `'${people.leadB.id}'`));
    expect(
      await asPerson('aline', async (client) => {
        await client.query(say('peer_feedback'));
        await client.query(mark);
        const seen = await client.query<{ kind: string }>(
          `SELECT kind FROM comments WHERE artifact_id = '${people.eric.id}'`,
        );
        return seen.rows;
      }),
      'only what she wrote herself',
    ).toEqual([{ kind: 'peer_feedback' }]);
    for (const kind of ['comment', 'revision_prompt']) {
      await expect(asPerson('aline', run(say(kind))), kind).rejects.toThrow(denied);
    }
    // Reviewers and the course lead have their own ways to answer.
    for (const name of ['leadB', 'admin'] as const) {
      await expect(asPerson(name, run(say('peer_feedback'))), name).rejects.toThrow(denied);
      await expect(asPerson(name, run(mark)), name).rejects.toThrow(/only decide/);
    }
    await expect(
      asPerson('aline', run(`UPDATE artifacts SET status = 'verified' WHERE ${draft}`)),
    ).rejects.toThrow(/only decide|row-level/);
    await db.admin.query(open(false));
    expect((await asPerson('aline', run(mark))).rowCount).toBe(0);
    await db.admin.query('DELETE FROM comments WHERE artifact_id = $1', [people.eric.id]);
    await db.admin.query('UPDATE enrollments SET cohort_id = $1 WHERE user_id = $2', [
      cohortA,
      people.aline.id,
    ]);
  });

  it('[FR-EVD-005] leaves what is known about a file to the check', async () => {
    const pass = (client: PoolClient) =>
      client.query(`UPDATE artifact_versions SET state = 'ready', sha256 = '\\x00'`);
    for (const name of names) {
      expect((await asPerson(name, pass)).rowCount, name).toBe(0);
    }
    const add = (state: string) => (client: PoolClient) =>
      client.query(
        `INSERT INTO artifact_versions
           (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
         VALUES (gen_random_uuid(), $1, 2, 'b.csv', 'csv', 1, gen_random_uuid(), $2, '')`,
        [people.aline.id, state],
      );
    await expect(asPerson('aline', add('ready'))).rejects.toThrow(denied);
    await expect(asPerson('eric', add('uploading'))).rejects.toThrow(denied);
    expect((await asPerson('aline', add('uploading'))).rowCount).toBe(1);
  });

  it('[FR-EVD-002] links evidence only to outcomes of its own course', async () => {
    const link = (outcome: string) => (client: PoolClient) =>
      client.query('INSERT INTO evidence_links VALUES ($1, $2)', [people.aline.id, outcome]);
    await expect(asPerson('aline', link(id(202)))).rejects.toThrow(denied);
    await expect(asPerson('eric', link(id(201)))).rejects.toThrow(denied);
  });

  it('[FR-EVD-010] keeps verified evidence, and what it was verified for', async () => {
    await db.admin.query('UPDATE artifacts SET verified_version = 1 WHERE owner_id = $1', [
      people.eric.id,
    ]);
    const run = (query: string) => (client: PoolClient) => client.query(query);
    expect((await asPerson('eric', run('DELETE FROM evidence_links'))).rowCount).toBe(0);
    await expect(asPerson('eric', run('UPDATE artifacts SET deleted_at = now()'))).rejects.toThrow(
      /check constraint/,
    );
    await expect(asPerson('eric', run('DELETE FROM artifacts'))).rejects.toThrow(denied);
    await expect(asPerson('eric', run('DELETE FROM artifact_versions'))).rejects.toThrow(denied);
  });

  it('[FR-EVD-012] lets staff add teaching files and take their own away, and students only read', async () => {
    const add = (module: string, state = 'uploading') =>
      `INSERT INTO teaching_resources (id, uploader_id, module_id, title, kind, file_name, file_type,
                                       size_bytes, storage_key, state, sha256)
       VALUES (gen_random_uuid(), app_user_id(), '${module}', 'More', 'handout', 'c.pdf', 'pdf', 1,
               'c', '${state}', ${state === 'ready' ? `''` : 'NULL'})`;
    const run = (query: string) => (client: PoolClient) => client.query(query);
    for (const name of ['reviewerA', 'leadB', 'unassigned', 'admin'] as const) {
      expect((await asPerson(name, run(add(id(201))))).rowCount, name).toBe(1);
      await expect(asPerson(name, run(add(id(201), 'ready'))), name).rejects.toThrow(denied);
    }
    for (const name of ['aline', 'funder'] as const) {
      await expect(asPerson(name, run(add(id(201)))), name).rejects.toThrow(denied);
    }
    for (const name of names) {
      const { rowCount } = await asPerson(
        name,
        run('UPDATE teaching_resources SET deleted_at = now()'),
      );
      expect(rowCount, name).toBe(name === 'reviewerA' || name === 'admin' ? 2 : 0);
    }
    for (const change of [`state = 'ready', sha256 = ''`, `storage_key = 'x'`, 'size_bytes = 2']) {
      const set = run(`UPDATE teaching_resources SET ${change} WHERE state = 'uploading'`);
      await expect(asPerson('reviewerA', set), change).rejects.toThrow(/only the check decides/);
    }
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
