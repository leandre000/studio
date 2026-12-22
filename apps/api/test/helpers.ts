import { createTestDatabase, type TestDatabase } from '@studio/db/testing';
import { migrate } from '@studio/db/migrations';
import type { Type } from '@nestjs/common';
import type { Server } from 'node:http';
import { pino, type Logger } from 'pino';
import { ROLES, type Role } from '@studio/shared';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';

export interface TestApi {
  server: Server;
  database: TestDatabase;
  logs: () => Record<string, unknown>[];
  close: () => Promise<void>;
}

/** A fixed user ID for each role, for checks that do not need real people. */
export const userIdFor = (role: Role): string =>
  `019b0000-0000-7000-8000-00000000000${ROLES.indexOf(role)}`;

/** The API on a real, migrated database. `x-test-role` stands in for signing in. */
export async function startTestApi(
  options: { controllers?: Type[]; env?: NodeJS.ProcessEnv } = {},
): Promise<TestApi> {
  const database = await createTestDatabase();
  await migrate(database.migratorUrl, 'up');

  const lines: string[] = [];
  const logger: Logger = pino({ level: 'info' }, { write: (line: string) => lines.push(line) });
  const app = await createApp({
    config: loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: database.appUrl,
      APP_ORIGIN: 'http://localhost:3000',
      ...options.env,
    }),
    logger,
    readIdentity: (request) => {
      const role = ROLES.find((known) => known === request.get('x-test-role'));
      return Promise.resolve(role ? { userId: userIdFor(role), roles: [role] } : null);
    },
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
