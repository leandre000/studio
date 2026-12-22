import { createTestDatabase, type TestDatabase } from '@studio/db/testing';
import { migrate } from '@studio/db/migrations';
import type { Type } from '@nestjs/common';
import type { Server } from 'node:http';
import { pino, type Logger } from 'pino';
import { ROLES, type Role } from '@studio/shared';
import type { CallerReader } from '../src/endpoint.guard.ts';
import type { fetchAllowed } from '../src/egress.ts';
import { createApp } from '../src/create-app.ts';
import { loadConfig } from '../src/config.ts';

export interface TestApi {
  server: Server;
  database: TestDatabase;
  logs: () => Record<string, unknown>[];
  close: () => Promise<void>;
}

export const APP_ORIGIN = 'http://localhost:3000';
/** Goes with `x-test-role` on requests that change something. */
export const TEST_CSRF = 'test-csrf';

/** A fixed user ID for each role, for checks that do not need real people. */
export const userIdFor = (role: Role): string =>
  `019b0000-0000-7000-8000-00000000000${ROLES.indexOf(role)}`;

const roleFromHeader: CallerReader = (request) => {
  const role = ROLES.find((known) => known === request.get('x-test-role'));
  if (!role) return Promise.resolve(null);
  const userId = userIdFor(role);
  return Promise.resolve({
    identity: { userId, roles: [role] },
    session: { id: userId, csrfToken: TEST_CSRF },
    mfa: 'done',
  });
};

/**
 * The API on a real, migrated database. `x-test-role` stands in for signing in, unless
 * `realSessions` is set. Nothing reaches the internet.
 */
export async function startTestApi(
  options: {
    controllers?: Type[];
    env?: NodeJS.ProcessEnv;
    realSessions?: boolean;
    fetcher?: typeof fetchAllowed;
  } = {},
): Promise<TestApi> {
  const database = await createTestDatabase();
  await migrate(database.migratorUrl, 'up');

  const lines: string[] = [];
  const logger: Logger = pino({ level: 'info' }, { write: (line: string) => lines.push(line) });
  const app = await createApp({
    config: loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: database.appUrl,
      APP_ORIGIN,
      ENCRYPTION_KEYS: `test:${Buffer.alloc(32, 7).toString('base64')}`,
      ...options.env,
    }),
    logger,
    fetcher: options.fetcher ?? (() => Promise.resolve(new Response(''))),
    ...(!options.realSessions && { readCaller: roleFromHeader }),
    controllers: options.controllers ?? [],
  }).catch(async (error: unknown) => {
    await database.drop();
    throw error;
  });
  await app.listen(0);
  return {
    server: app.getHttpServer() as Server,
    database,
    logs: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>),
    close: async () => {
      await app.close();
      await database.drop();
    },
  };
}
