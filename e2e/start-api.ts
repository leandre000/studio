import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import { migrate, runSeed } from '@studio/db/migrations';
import { createTestDatabase } from '@studio/db/testing';
import { serveHttps } from './https.ts';
import { API_PORT, APP_ORIGIN, ENCRYPTION_KEY } from './settings.ts';

/** Starts the built API on a new database with the demo courses, and HTTPS. Returns how to stop it again. */
export default async function startApi(): Promise<() => Promise<void>> {
  const database = await createTestDatabase();
  await migrate(database.migratorUrl, 'up');
  await runSeed(database.migratorUrl, 'reference');
  await runSeed(database.migratorUrl, 'demo');

  // Tests inherit these too, to reach the database and make the first administrator.
  Object.assign(process.env, {
    DATABASE_URL: database.appUrl,
    DATABASE_URL_E2E_ADMIN: database.adminUrl,
    APP_ORIGIN,
    ENCRYPTION_KEYS: `e2e:${ENCRYPTION_KEY.toString('base64')}`,
  });
  const https = serveHttps();
  // Vercel does not let a CommonJS package load an ES module, so the tests do not either.
  const options = ['--no-experimental-require-module', '../apps/api/dist/main.js'];
  const api = spawn(process.execPath, options, {
    env: { ...process.env, PORT: String(API_PORT), LOG_LEVEL: 'warn' },
    stdio: 'inherit',
  });
  const stop = async () => {
    https.close();
    if (api.exitCode === null) {
      api.kill();
      await once(api, 'exit');
    }
    await database.drop();
  };

  for (let tries = 0; tries < 100; tries++) {
    const answer = await fetch(`http://localhost:${API_PORT}/healthz`).catch(() => undefined);
    if (answer?.ok) return stop;
    if (api.exitCode !== null) break;
    await setTimeout(100);
  }
  await stop();
  throw new Error('The API did not start');
}
