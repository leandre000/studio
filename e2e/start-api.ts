import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { migrate, runSeed } from '@studio/db/migrations';
import { createTestDatabase } from '@studio/db/testing';
import { startLocalStorage } from '../apps/api/test/storage-server.ts';
import { makeCertificate, serveHttps } from './https.ts';
import {
  API_PORT,
  APP_ORIGIN,
  ENCRYPTION_KEY,
  HTTPS_PORT,
  STORAGE_ORIGIN,
  STORAGE_PORT,
  WEB_PORT,
} from './settings.ts';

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
  const certificate = makeCertificate();
  const folder = await mkdtemp(join(tmpdir(), 'studio-'));
  const certificateFile = join(folder, 'certificate.pem');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- made just above
  await writeFile(certificateFile, certificate);
  const storage = await startLocalStorage(APP_ORIGIN);
  const fronts = [
    serveHttps(certificate, HTTPS_PORT, WEB_PORT),
    serveHttps(certificate, STORAGE_PORT, storage.port),
  ];
  // Vercel does not let a CommonJS package load an ES module, so the tests do not either.
  const options = ['--no-experimental-require-module', 'run-like-vercel.ts'];
  const api = spawn(process.execPath, options, {
    env: {
      ...process.env,
      ...storage.env,
      STORAGE_ENDPOINT: STORAGE_ORIGIN,
      TEST_DATA_ONLY: 'true',
      LIVE_ENABLED: 'true',
      NODE_EXTRA_CA_CERTS: certificateFile,
      PORT: String(API_PORT),
      LOG_LEVEL: 'warn',
    },
    stdio: 'inherit',
  });
  const stop = async () => {
    for (const front of fronts) front.close();
    await storage.close();
    if (api.exitCode === null) {
      api.kill();
      await once(api, 'exit');
    }
    await database.drop();
    await rm(folder, { recursive: true });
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
