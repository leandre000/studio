import type { Pool } from 'pg';
import { newToken, SESSION_COOKIE } from '../apps/api/src/identity/tokens.ts';

/** People who are signed in already, each with the cookie that shows it. */
export async function addPeople(database: Pool, role: string, count: number) {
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
