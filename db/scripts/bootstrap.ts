import { bootstrapRoles, DATABASE_ROLES } from '../src/roles.ts';
import { requireEnv } from './env.ts';

/** Takes each role's password from the URL that role will connect with. */
function passwordFrom(name: string, role: string): string {
  const url = new URL(requireEnv(name));
  if (url.username !== role) throw new Error(`${name} must sign in as ${role}.`);
  if (!url.password) throw new Error(`${name} has no password.`);
  return decodeURIComponent(url.password);
}

await bootstrapRoles(requireEnv('DATABASE_URL_ADMIN'), {
  migrator: passwordFrom('DATABASE_URL_MIGRATOR', DATABASE_ROLES.migrator),
  app: passwordFrom('DATABASE_URL', DATABASE_ROLES.app),
  readonly: passwordFrom('DATABASE_URL_READONLY', DATABASE_ROLES.readonly),
});
console.log('Database roles are ready.');
