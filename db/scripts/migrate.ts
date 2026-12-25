import { isForRealPeople, migrate } from '../src/migrations.ts';
import { requireEnv } from './env.ts';

const direction = process.argv[2];
if (direction !== 'up' && direction !== 'down') {
  throw new Error('Usage: migrate.ts up | down [how many]. "down" reverses the latest one.');
}
const url = requireEnv('DATABASE_URL_MIGRATOR');
if (direction === 'down' && (await isForRealPeople(url))) {
  // Going backwards deletes tables and columns, with what people wrote in them.
  throw new Error('Real people use this database. See docs/runbooks/go-back.md');
}

const applied = await migrate(
  url,
  direction,
  direction === 'down' ? Number(process.argv[3] ?? 1) : undefined,
);
console.log(applied.length > 0 ? `${direction}: ${applied.join(', ')}` : 'Nothing to migrate.');
