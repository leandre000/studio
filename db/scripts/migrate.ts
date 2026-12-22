import { migrate } from '../src/migrations.ts';
import { requireEnv } from './env.ts';

const direction = process.argv[2];
if (direction !== 'up' && direction !== 'down') {
  throw new Error('Usage: migrate.ts up|down. "down" reverses the latest migration only.');
}

const applied = await migrate(requireEnv('DATABASE_URL_MIGRATOR'), direction);
console.log(applied.length > 0 ? `${direction}: ${applied.join(', ')}` : 'Nothing to migrate.');
