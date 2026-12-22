import { execFileSync } from 'node:child_process';
import { requireEnv } from './env.ts';

// Describes the migrated database as TypeScript types, for the API's queries.
execFileSync(
  'kysely-codegen',
  [
    '--dialect=postgres',
    `--url=${requireEnv('DATABASE_URL_MIGRATOR')}`,
    '--exclude-pattern=schema_migrations',
    '--out-file=src/types.ts',
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit' },
);
