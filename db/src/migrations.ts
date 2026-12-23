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

/** `reference` runs in every environment, and the demo ones never in production. */
export async function runSeed(
  databaseUrl: string,
  name: 'reference' | 'demo' | 'demo-people',
): Promise<void> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- `name` is a fixed list
  const sql = await readFile(new URL(`../seeds/${name}.sql`, import.meta.url), 'utf8');
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(`BEGIN; ${sql}; COMMIT;`);
  } finally {
    await client.end();
  }
}
