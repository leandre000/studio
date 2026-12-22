import { Client, escapeIdentifier, escapeLiteral } from 'pg';

export const DATABASE_ROLES = {
  /** Owns the tables. Runs migrations and seeds, from the pipeline only. */
  migrator: 'studio_migrator',
  /** The API. Row-level security applies to it. */
  app: 'studio_app',
  /** Reporting. Sees nothing until a migration grants it a view. */
  readonly: 'studio_readonly',
} as const;

export type RolePasswords = Record<keyof typeof DATABASE_ROLES, string>;

/**
 * Prepares a new database: creates the three roles, or resets their passwords if
 * they exist, and lets only the migrator create tables. Needs an administrator URL.
 */
export async function bootstrapRoles(adminUrl: string, passwords: RolePasswords): Promise<void> {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const [key, role] of Object.entries(DATABASE_ROLES)) {
      const password = escapeLiteral(passwords[key as keyof typeof DATABASE_ROLES]);
      const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
      await client.query(
        `${rowCount ? 'ALTER' : 'CREATE'} ROLE ${role} LOGIN PASSWORD ${password}`,
      );
    }
    const { rows } = await client.query<{ name: string }>('SELECT current_database() AS name');
    const database = escapeIdentifier(rows[0]?.name ?? '');
    await client.query(`
      REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
      GRANT CONNECT, CREATE ON DATABASE ${database} TO studio_migrator;
      GRANT CONNECT ON DATABASE ${database} TO studio_app, studio_readonly;
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      GRANT CREATE, USAGE ON SCHEMA public TO studio_migrator;
      GRANT USAGE ON SCHEMA public TO studio_app, studio_readonly;
    `);
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}
