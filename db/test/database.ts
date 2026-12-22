import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { Client, Pool, type PoolClient } from 'pg';
import type { Role } from '@studio/shared';
import { bootstrapRoles, DATABASE_ROLES } from '../src/roles.ts';

// Fixed, because roles are shared by every test database on the same server.
const PASSWORDS = { migrator: 'test-migrator', app: 'test-app', readonly: 'test-readonly' };

export interface TestDatabase {
  migratorUrl: string;
  appUrl: string;
  adminUrl: string;
  /** Superuser. For arranging data, never for checking access. */
  admin: Pool;
  app: Pool;
  drop: () => Promise<void>;
}

/** An empty PostgreSQL 18 database, from TEST_DATABASE_ADMIN_URL or a container. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const configuredUrl = process.env['TEST_DATABASE_ADMIN_URL'];
  const container = configuredUrl
    ? undefined
    : await new PostgreSqlContainer('postgres:18-alpine').start();
  const serverUrl = configuredUrl ?? container?.getConnectionUri() ?? '';
  const name = `test_${randomUUID().replaceAll('-', '')}`;

  const urlFor = (user?: string, password?: string): string => {
    const url = new URL(serverUrl);
    url.pathname = `/${name}`;
    if (user && password) {
      url.username = user;
      url.password = password;
    }
    return url.href;
  };

  const server = new Client({ connectionString: serverUrl });
  await server.connect();
  await server.query(`CREATE DATABASE ${name}`);
  // Roles belong to the whole server, so test runs side by side take turns creating them.
  await server.query(`SELECT pg_advisory_lock(hashtext('studio_test_roles'))`);
  await bootstrapRoles(urlFor(), PASSWORDS);
  await server.query(`SELECT pg_advisory_unlock_all()`);

  const hasConnections = async (): Promise<boolean> => {
    const { rowCount } = await server.query('SELECT 1 FROM pg_stat_activity WHERE datname = $1', [
      name,
    ]);
    return rowCount !== 0;
  };

  const admin = new Pool({ connectionString: urlFor(), max: 2 });
  const appUrl = urlFor(DATABASE_ROLES.app, PASSWORDS.app);
  const app = new Pool({ connectionString: appUrl, max: 2 });
  return {
    migratorUrl: urlFor(DATABASE_ROLES.migrator, PASSWORDS.migrator),
    appUrl,
    adminUrl: urlFor(),
    admin,
    app,
    drop: async () => {
      await Promise.all([admin.end(), app.end()]);
      // A pool reports itself closed slightly before the server lets its connections go.
      // Forcing the drop in that gap would end them with an error.
      while (await hasConnections()) await setTimeout(20);
      await server.query(`DROP DATABASE ${name}`);
      await server.end();
      await container?.stop();
    },
  };
}

export interface Identity {
  id: string;
  roles: (Role | 'system')[];
}

/** Runs one transaction as the API would for this person, then rolls it back. */
export async function actAs<T>(
  pool: Pool,
  identity: Identity | null,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.user_id', $1, true), set_config('app.roles', $2, true)`,
      [identity?.id ?? '', identity?.roles.join(',') ?? ''],
    );
    return await work(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}
