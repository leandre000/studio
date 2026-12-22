import { parseArgs } from 'node:util';
import { pino } from 'pino';
import { loadConfig } from './config.ts';
import { Database } from './database.ts';
import { PeopleService } from './identity/people.service.ts';
import { SecretBox } from './secret-box.ts';

// Run once on a new installation: pnpm first-admin --email you@example.org --name "Your name"
const { email, name } = parseArgs({
  options: { email: { type: 'string' }, name: { type: 'string' } },
}).values;
if (!email || !name) throw new Error('Give --email and --name');

const config = loadConfig(process.env);
const database = new Database(config.DATABASE_URL, 1, pino({ level: 'silent' }));
try {
  const people = new PeopleService({
    database,
    box: new SecretBox(config.ENCRYPTION_KEYS),
    appOrigin: config.APP_ORIGIN,
  });
  const link = await people.inviteFirstAdmin({ email, fullName: name });
  console.log(`Open this link within 48 hours to choose a password. It works once.\n${link}`);
} finally {
  await database.close();
}
