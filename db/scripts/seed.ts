import { runSeed } from '../src/migrations.ts';
import { requireEnv } from './env.ts';

const url = requireEnv('DATABASE_URL_MIGRATOR');
await runSeed(url, 'reference');
await runSeed(url, 'demo');
console.log('Seeded the six courses, the default settings and the demo content.');
