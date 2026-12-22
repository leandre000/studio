import { runSeed } from '../src/migrations.ts';
import { requireEnv } from './env.ts';

await runSeed(requireEnv('DATABASE_URL_MIGRATOR'), 'reference');
console.log('Seeded the six courses and the default settings.');
