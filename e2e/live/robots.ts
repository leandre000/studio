import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { isForRealPeople } from '@studio/db/migrations';
import { hashPassword } from '../../apps/api/src/identity/passwords.ts';

const url = (process.env['DATABASE_URL_E2E_ADMIN'] ?? '').replace(/\s/g, '');
const database = new Pool({ connectionString: url, max: 1 });

/** No email is ever sent to such an address (RFC 2606). */
const ADDRESS = '@robots.invalid';
const NAMES = 'Robot %';
const run = randomBytes(3).toString('hex');

/** Hides something from the public log of GitHub. */
export function keepSecret(text: string): string {
  if (process.env['CI'] && text) console.log(`::add-mask::${text}`);
  return text;
}

/** A new one each time, because the site and this file are public. */
export const password = keepSecret(randomBytes(18).toString('base64url'));
export const nameOf = (what: string) => `Robot ${what} ${run}`;
export const emailOf = (what: string) => `${what}-${run}${ADDRESS}`;

/** The one account that nobody can invite. It invites the others. */
export async function addAdministrator(): Promise<void> {
  const { rows } = await database.query<{ id: string }>(
    `INSERT INTO users (id, email, full_name, password_hash, status)
     VALUES (gen_random_uuid(), $1, $2, $3, 'active') RETURNING id`,
    [emailOf('administrator'), nameOf('Administrator'), await hashPassword(password)],
  );
  await database.query(`INSERT INTO user_roles VALUES ($1, 'admin')`, [rows[0]?.id]);
}

export async function refuseRealPeople(): Promise<void> {
  if (await isForRealPeople(url)) throw new Error('Real people use this database');
}

/** Takes away every robot and what they made, also after a run that stopped halfway. */
export async function removeRobots(): Promise<void> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.roles', 'admin', true)`);
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE email LIKE '%' || $1 AND deleted_at IS NULL`,
      [ADDRESS],
    );
    const robots = rows.map(({ id }) => id);
    const sessions = `(SELECT s.id FROM live_sessions s JOIN cohorts h ON h.id = s.cohort_id
                        WHERE h.name LIKE $1)`;
    await client.query(
      `DELETE FROM exercise_responses WHERE exercise_id IN
         (SELECT id FROM exercises WHERE session_id IN ${sessions})`,
      [NAMES],
    );
    for (const table of [
      'live_frames',
      'exercises',
      'live_participants',
      'live_session_resources',
      'projection_tokens',
    ]) {
      await client.query(`DELETE FROM ${table} WHERE session_id IN ${sessions}`, [NAMES]);
    }
    await client.query(`DELETE FROM live_sessions WHERE id IN ${sessions}`, [NAMES]);
    await client.query(
      `DELETE FROM report_releases WHERE report_id IN (SELECT id FROM reports WHERE title LIKE $1)`,
      [NAMES],
    );
    await client.query('DELETE FROM reports WHERE title LIKE $1', [NAMES]);
    // Only the API may call erase_published(), so this does the same for them.
    await client.query(
      `INSERT INTO files_to_remove (storage_key)
       SELECT pdf_key FROM publications WHERE author_id = ANY ($1) AND pdf_key IS NOT NULL
       ON CONFLICT DO NOTHING`,
      [robots],
    );
    await client.query(
      `DELETE FROM notifications WHERE publication_id IN
         (SELECT id FROM publications WHERE author_id = ANY ($1))`,
      [robots],
    );
    await client.query('DELETE FROM portfolios WHERE student_id = ANY ($1)', [robots]);
    await client.query('DELETE FROM publications WHERE author_id = ANY ($1)', [robots]);
    for (const robot of robots) {
      await client.query('SELECT erase_person($1)', [robot]);
    }
    await client.query('DELETE FROM cohorts WHERE name LIKE $1', [NAMES]);
    const { rows: written } = await client.query<{ id: string }>(
      'SELECT DISTINCT course_version_id AS id FROM modules WHERE title LIKE $1',
      [NAMES],
    );
    const courses = written.map(({ id }) => id);
    await client.query(
      `DELETE FROM outcomes WHERE module_id IN
         (SELECT id FROM modules WHERE course_version_id = ANY ($1))`,
      [courses],
    );
    await client.query('DELETE FROM modules WHERE course_version_id = ANY ($1)', [courses]);
    await client.query('DELETE FROM course_versions WHERE id = ANY ($1)', [courses]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export const disconnect = () => database.end();
