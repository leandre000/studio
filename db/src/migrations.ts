import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Client } from 'pg';

const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Applies every pending migration, or reverses the latest `count`. All of them run
 * in one transaction, so a failure leaves the database as it was.
 */
export async function migrate(
  databaseUrl: string,
  direction: 'up' | 'down',
  count = direction === 'up' ? Infinity : 1,
): Promise<string[]> {
  const applied = await runner({
    databaseUrl,
    dir: migrationsDir,
    direction,
    count,
    migrationsTable: 'schema_migrations',
    migrationLoaderStrategies: [{ extensions: ['.sql'], loader: 'sql' }],
    log: () => undefined,
  });
  return applied.map((migration) => migration.name);
}

const REAL = 'Real people use this database.';

/** Set by `keepForRealPeople`. A copy that was restored from a backup does not have it. */
export async function isForRealPeople(databaseUrl: string): Promise<boolean> {
  return withClient(databaseUrl, async (client) => {
    const { rows } = await client.query<{ note: string | null }>(
      `SELECT obj_description('public'::regnamespace) AS note`,
    );
    return rows[0]?.note === REAL;
  });
}

/**
 * Marks a database, so that no script adds made-up people to it or takes tables away.
 * Refuses one that has made-up people already.
 */
export async function keepForRealPeople(adminUrl: string): Promise<void> {
  await withClient(adminUrl, async (client) => {
    const { rowCount } = await client.query(
      `SELECT FROM users WHERE email LIKE '%@demo.invalid' LIMIT 1`,
    );
    if (rowCount) throw new Error('This database has made-up people, so it is not for real ones');
    await client.query(`COMMENT ON SCHEMA public IS '${REAL}'`);
  });
}

/** `reference` runs in every environment, and the demo ones never in production. */
export async function runSeed(
  databaseUrl: string,
  name: 'reference' | 'demo' | 'demo-people' | 'no-demo-people',
): Promise<void> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- `name` is a fixed list
  const sql = await readFile(new URL(`../seeds/${name}.sql`, import.meta.url), 'utf8');
  if (name !== 'reference' && (await isForRealPeople(databaseUrl))) {
    throw new Error('Real people use this database, so made-up ones have no place in it');
  }
  await withClient(databaseUrl, (client) => client.query(`BEGIN; ${sql}; COMMIT;`));
}

async function withClient<T>(url: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
