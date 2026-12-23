import { runSeed } from '../src/migrations.ts';
import { requireEnv } from './env.ts';

const url = requireEnv('DATABASE_URL_MIGRATOR');
await runSeed(url, 'reference');
await runSeed(url, 'demo');
await runSeed(url, 'demo-people');
console.log('Seeded the six courses, the default settings and the demo content and people.');
