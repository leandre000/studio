import { createHmac } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { keepForRealPeople, migrate, runSeed } from '../src/migrations.ts';
import { bootstrapRoles, DATABASE_ROLES } from '../src/roles.ts';
import { requireEnv } from './env.ts';

// Brings a hosted database up to date, and writes the address the API should use to a file.
// Only the administrator's address has to be kept. The three roles' passwords follow from it,
// so changing that one password changes them all.
const admin = new URL(requireEnv('DATABASE_URL_ADMIN'));
// Neon's shared connections do not keep locks between statements, which migrations need.
admin.hostname = admin.hostname.replace('-pooler.', '.');

const passwordOf = (role: string): string =>
  createHmac('sha256', decodeURIComponent(admin.password)).update(role).digest('base64url');

const addressOf = (role: string): URL => {
  const url = new URL(admin);
  url.username = role;
  url.password = passwordOf(role);
  return url;
};

const { migrator, app, readonly } = DATABASE_ROLES;
await bootstrapRoles(admin.href, {
  migrator: passwordOf(migrator),
  app: passwordOf(app),
  readonly: passwordOf(readonly),
});
const applied = await migrate(addressOf(migrator).href, 'up');
await runSeed(addressOf(migrator).href, 'reference');
if (process.env['PLACE'] === 'staging') {
  // Without the mark for real people, so that the automatic people may still try every version.
  await runSeed(addressOf(migrator).href, 'no-demo');
} else if (process.env['TEST_DATA_ONLY'] === 'true') {
  // Made-up courses, which never belong on a site for real students (TDB 4.6).
  await runSeed(addressOf(migrator).href, 'demo');
} else {
  await keepForRealPeople(admin.href);
}
console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'Nothing to migrate.');

const appAddress = addressOf(app);
// Many short-lived copies of the API share the database, so they do need shared connections.
appAddress.hostname = appAddress.hostname.replace(/^(ep-[^.]+)\./, '$1-pooler.');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- chosen by the pipeline
await writeFile(requireEnv('APP_DATABASE_URL_FILE'), appAddress.href, { mode: 0o600 });
