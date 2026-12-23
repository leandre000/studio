import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchAllowed } from '../src/egress.ts';
import type { PersonExport } from '../src/privacy/privacy.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';
import { startLocalStorage, type LocalStorage } from './storage-server.ts';

const DIANE = '019b0000-0000-7000-8000-000000000401';
const ERIC = '019b0000-0000-7000-8000-000000000402';
const WORKBOOK = '019b0000-0000-7000-8000-000000000201';
const SECTION = '019b0000-0000-7000-8000-000000000301';
const EVIDENCE = '019b0000-0000-7000-8000-000000000501';
const ERICS_EVIDENCE = '019b0000-0000-7000-8000-000000000502';
const SESSION = '019b0000-0000-7000-8000-000000000601';
/** In everything that Diane typed, and in nothing else. */
const MARK = 'umugezi';
const ADDRESS = '197.243.10.20';

let api: TestApi;
let storage: LocalStorage;

const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (role: Role, method: 'post' | 'delete' | 'get', path: string) => {
  const agent = request(api.server);
  return agent[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};

const tables = async () =>
  (
    await sql<{ name: string }>(
      `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'`,
    )
  ).rows.map(({ name }) => name);
/** Every table that has this text anywhere, however it is stored. */
async function placesOf(text: string): Promise<string[]> {
  const found: string[] = [];
  for (const table of await tables()) {
    const { rowCount } = await sql(
      `SELECT 1 FROM ${table} t WHERE position(lower($1) IN lower(t::text)) > 0 LIMIT 1`,
      [text],
    );
    if (rowCount) found.push(table);
  }
  return found.sort();
}

beforeAll(async () => {
  storage = await startLocalStorage(APP_ORIGIN);
  api = await startTestApi({
    env: { ...storage.env, TEST_DATA_ONLY: 'true' },
    fetcher: fetchAllowed,
  });
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const [id, name, role] of [
    [userIdFor('admin'), 'The admin', 'admin'],
    [userIdFor('reviewer'), 'The reviewer', 'reviewer'],
    [DIANE, 'Diane Keza', 'student'],
    [ERIC, 'Eric Mugabo', 'student'],
  ]) {
    await sql(`INSERT INTO users (id, email, full_name, status) VALUES ($1, $2, $3, 'active')`, [
      id,
      `${name?.toLowerCase().replace(' ', '.')}@example.test`,
      name,
    ]);
    await sql('INSERT INTO user_roles VALUES ($1, $2)', [id, role]);
  }
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT u, u, h.id, v.id
       FROM unnest($1::uuid[]) u, cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [[DIANE, ERIC]],
  );
  // Something of hers in every table that can hold it.
  await api.database.admin.query(`
    INSERT INTO sessions (id, user_id, token_hash, csrf_secret, ip, user_agent, expires_at)
      VALUES (gen_random_uuid(), '${DIANE}', '1', '1', '${ADDRESS}', '${MARK} browser', now());
    INSERT INTO invitations (id, user_id, token_hash, expires_at)
      VALUES (gen_random_uuid(), '${DIANE}', '2', now());
    INSERT INTO password_resets (id, user_id, token_hash, expires_at)
      VALUES (gen_random_uuid(), '${DIANE}', '3', now());
    INSERT INTO email_changes (id, user_id, new_email, token_hash, expires_at)
      VALUES (gen_random_uuid(), '${DIANE}', '${MARK}@example.test', '4', now());
    INSERT INTO mfa_recovery_codes (id, user_id, code_hash)
      VALUES (gen_random_uuid(), '${DIANE}', '5');
    INSERT INTO consents (id, user_id, kind, document_version)
      VALUES (gen_random_uuid(), '${DIANE}', 'privacy_notice', '1');
    INSERT INTO user_prefs (user_id) VALUES ('${DIANE}');
    INSERT INTO notification_prefs (user_id) VALUES ('${DIANE}');
    INSERT INTO email_outbox (id, user_id, template, payload_enc)
      VALUES (gen_random_uuid(), '${DIANE}', 'invitation', '${MARK}');
    INSERT INTO engagement_weeks (user_id, week_start) VALUES ('${DIANE}', '2026-12-21');
    INSERT INTO achievements (user_id, code) VALUES ('${DIANE}', 'first_words');
    INSERT INTO celebrations (user_id, moment) VALUES ('${DIANE}', 'first_words');
    INSERT INTO sources (id, owner_id, title, authors)
      VALUES (gen_random_uuid(), '${DIANE}', '${MARK}', '{${MARK}}');
    INSERT INTO workbooks (id, enrollment_id, module_id, owner_id)
      SELECT '${WORKBOOK}', '${DIANE}', m.id, '${DIANE}' FROM modules m
        JOIN enrollments e ON e.course_version_id = m.course_version_id
       WHERE e.id = '${DIANE}' ORDER BY m.position LIMIT 1;
    INSERT INTO workbook_sections (id, workbook_id, position, title, content_md)
      VALUES ('${SECTION}', '${WORKBOOK}', 1, 'Methods', 'The ${MARK} runs here');
    INSERT INTO workbook_versions
           (id, section_id, revision, content_md, word_count, saved_by, retained_reason)
      VALUES (gen_random_uuid(), '${SECTION}', 1, 'The ${MARK} ran here', 4, '${DIANE}', 'submitted');
    INSERT INTO section_reviewers (section_id, reviewer_id, assigned_by)
      VALUES ('${SECTION}', '${userIdFor('reviewer')}', '${userIdFor('admin')}');
    INSERT INTO artifacts (id, owner_id, enrollment_id, title, status) VALUES
      ('${EVIDENCE}', '${DIANE}', '${DIANE}', '${MARK} counts', 'verified'),
      ('${ERICS_EVIDENCE}', '${ERIC}', '${ERIC}', 'Plot counts', 'draft');
    INSERT INTO artifact_versions
           (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
      VALUES (gen_random_uuid(), '${EVIDENCE}', 1, '${MARK}/counts.csv', 'csv', 3, 'files/hers', 'ready', '1'),
             (gen_random_uuid(), '${EVIDENCE}', 2, 'newer.csv', 'csv', 3, 'files/coming', 'uploading', NULL),
             (gen_random_uuid(), '${ERICS_EVIDENCE}', 1, 'counts.csv', 'csv', 3, 'files/his', 'ready', '1');
    INSERT INTO evidence_links (artifact_id, outcome_id)
      SELECT '${EVIDENCE}', o.id FROM outcomes o LIMIT 1;
    INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, note)
      VALUES ('${EVIDENCE}', '${DIANE}', '${EVIDENCE}', 1, 'About the ${MARK}');
    INSERT INTO comments (id, artifact_id, section_id, author_id, body) VALUES
      (gen_random_uuid(), '${EVIDENCE}', NULL, '${userIdFor('reviewer')}', 'Diane, name the ${MARK}'),
      (gen_random_uuid(), NULL, '${SECTION}', '${ERIC}', 'Which ${MARK}?'),
      (gen_random_uuid(), '${ERICS_EVIDENCE}', NULL, '${DIANE}', 'Add the date');
    INSERT INTO notifications (id, user_id, kind, artifact_id, review_item_id) VALUES
      (gen_random_uuid(), '${DIANE}', 'evidence_verified', '${EVIDENCE}', '${EVIDENCE}'),
      (gen_random_uuid(), '${userIdFor('reviewer')}', 'review_assigned', '${EVIDENCE}', '${EVIDENCE}');
    INSERT INTO live_sessions (id, cohort_id, module_id, host_id, title, starts_at, screen, spotlight_user_id)
      SELECT '${SESSION}', h.id, w.module_id, '${userIdFor('reviewer')}', 'Counting birds', now(), 'spotlight', '${DIANE}'
        FROM cohorts h, workbooks w;
    INSERT INTO live_participants (session_id, user_id, number) VALUES ('${SESSION}', '${DIANE}', 1);
    INSERT INTO exercises (id, session_id, title, prompt)
      VALUES ('${SESSION}', '${SESSION}', 'Your method', 'Write it');
    INSERT INTO exercise_responses (exercise_id, user_id, section_id)
      VALUES ('${SESSION}', '${DIANE}', '${SECTION}');
    INSERT INTO live_frames (session_id, user_id, content_md)
      VALUES ('${SESSION}', '${DIANE}', 'The ${MARK}');
    INSERT INTO audit_log (actor_id, action) VALUES ('${DIANE}', 'auth.sign_in');
    INSERT INTO audit_log (action, target_type, target_id)
      VALUES ('auth.sign_in_failed', 'user', '${DIANE}');
    INSERT INTO audit_ip SELECT id, '${ADDRESS}' FROM audit_log;`);
  const csv = { bytes: Buffer.from('a,b'), type: 'text/csv' };
  for (const key of ['files/hers', 'files/hers-small', 'files/coming', 'files/his']) {
    storage.files.set(`/uploads/${key}`, csv);
  }
});
afterAll(async () => {
  await api.close();
  await storage.close();
});

describe("a person's data [FR-ADM-007][NFR-CMP-002]", () => {
  it('is only for administrators', async () => {
    for (const role of ['student', 'reviewer', 'course_lead', 'funder'] as const) {
      await call(role, 'post', `/users/${DIANE}/export`).expect(403);
      await call(role, 'delete', `/users/${DIANE}`).expect(403);
    }
    await call('admin', 'post', `/users/${WORKBOOK}/export`).expect(404);
    await call('admin', 'delete', `/users/${WORKBOOK}`).expect(404);
    await call('admin', 'delete', `/users/${userIdFor('admin')}`).expect(403);
  });

  it('comes out whole, with the files, and without the names of others', async () => {
    const { data, files } = (await call('admin', 'post', `/users/${DIANE}/export`).expect(200))
      .body as PersonExport;
    expect(data).toMatchObject({
      account: { fullName: 'Diane Keza', email: 'diane.keza@example.test', roles: ['student'] },
      courses: [{ course: 'RES 202' }],
      workbooks: [
        {
          sections: [
            {
              text: `The ${MARK} runs here`,
              comments: [{ text: `Which ${MARK}?`, fromThem: false }],
              keptVersions: [{ text: `The ${MARK} ran here` }],
            },
          ],
        },
      ],
      evidence: [{ title: `${MARK} counts`, comments: [{ fromThem: false }] }],
      commentsToOthers: [{ text: 'Add the date' }],
      liveSessions: [{ session: 'Counting birds' }],
      signIns: [{ address: ADDRESS }],
    });
    expect(files.map(({ name }) => name)).toEqual([`evidence/1-v1-${MARK}_counts.csv`]);
    expect(await (await fetch(files[0]?.url ?? '')).text()).toBe('a,b');
    const text = JSON.stringify({ data, files });
    for (const other of ['Eric', 'Plot counts', 'The reviewer', 'storageKey', 'token']) {
      expect(text).not.toContain(other);
    }
  });

  it('is gone after erasure, in the database, the storage and the logs (J15)', async () => {
    await call('admin', 'delete', `/users/${DIANE}`).expect(204);
    for (const text of [MARK, 'Diane', 'Keza', ADDRESS]) {
      expect(await placesOf(text), text).toEqual([]);
      expect(JSON.stringify(api.logs())).not.toContain(text);
    }
    // Only where an ID alone says nothing about her, or belongs to the work of somebody else.
    expect(await placesOf(DIANE)).toEqual(['audit_log', 'comments', 'consents', 'users']);
    await vi.waitFor(() => {
      expect([...storage.files.keys()].sort()).toEqual([
        '/uploads/files/coming',
        '/uploads/files/his',
      ]);
    });
    const { rows: left } = await sql(
      `SELECT storage_key, next_attempt_at > now() + interval '9 minutes' AS later
         FROM files_to_remove ORDER BY storage_key`,
    );
    expect(left).toEqual([
      { storage_key: 'files/coming', later: true },
      { storage_key: 'files/coming-small', later: true },
    ]);
  });

  it('leaves entries in the audit log, with IDs alone, and what she gave to others', async () => {
    const { rows } = await sql(
      `SELECT action, actor_id, target_id, detail FROM audit_log
        WHERE action LIKE 'data.%' ORDER BY id`,
    );
    const by = { actor_id: userIdFor('admin'), target_id: DIANE, detail: {} };
    expect(rows).toEqual([
      { action: 'data.exported', ...by },
      { action: 'data.erased', ...by },
    ]);
    const { rows: comments } = await sql(
      `SELECT u.full_name, k.body FROM comments k JOIN users u ON u.id = k.author_id`,
    );
    expect(comments).toEqual([{ full_name: 'Former RCIL trainee', body: 'Add the date' }]);
    await call('admin', 'post', `/users/${DIANE}/export`).expect(404);
    await call('admin', 'delete', `/users/${DIANE}`).expect(404);
    const { text } = await call('admin', 'get', '/users').expect(200);
    expect(text).not.toContain(DIANE);
  });

  it('frees what waited for a member of staff, and keeps what they made', async () => {
    const reviewer = userIdFor('reviewer');
    await sql(
      `INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, assignee_id)
       VALUES (gen_random_uuid(), $1, $2, 1, $3)`,
      [ERIC, ERICS_EVIDENCE, reviewer],
    );
    await call('admin', 'delete', `/users/${reviewer}`).expect(204);
    expect((await sql('SELECT assignee_id FROM review_items')).rows).toEqual([
      { assignee_id: null },
    ]);
    expect((await sql('SELECT title FROM live_sessions')).rowCount).toBe(1);
    expect((await sql('SELECT full_name FROM users WHERE id = $1', [reviewer])).rows).toEqual([
      { full_name: 'Former RCIL staff' },
    ]);
  });

  it('is asked about for every table that points at people', async () => {
    // A new table fails here until erase_person and export_person know what to do with it.
    const { rows } = await sql<{ name: string }>(
      `SELECT DISTINCT c.relname AS name FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
        WHERE k.contype = 'f' AND k.confrelid IN ('users'::regclass, 'enrollments'::regclass)
          AND NOT EXISTS (
            SELECT 1 FROM pg_policies p
             WHERE p.tablename = c.relname AND p.policyname = c.relname || '_whole_person')`,
    );
    // Who issued a code or changed a setting, by ID alone.
    expect(rows.map(({ name }) => name).sort()).toEqual([
      'adoptions',
      'projection_tokens',
      'reports',
      'service_principals',
      'settings',
    ]);
  });
});
