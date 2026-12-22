import { Controller, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import type { Config } from './config.ts';
import { Database } from './database.ts';
import { Endpoint } from './endpoint.ts';
import { CONFIG } from './tokens.ts';

const health = z.object({
  status: z.literal('ok'),
  db: z.enum(['ok', 'waking']),
  /** The commit that is running, so a deployment can tell when it is live. */
  version: z.string(),
});
type Health = z.infer<typeof health>;

const PING_WAIT_MS = 2_000;

/** Outside /api/v1, so the hosting platform and uptime checks can reach it, not the web app. */
@Controller()
export class HealthController {
  readonly #database: Database;
  readonly #version: string;

  constructor(@Inject(Database) database: Database, @Inject(CONFIG) config: Config) {
    this.#database = database;
    this.#version = config.RELEASE ?? 'local';
  }

  @Endpoint({
    method: 'GET',
    path: '/healthz',
    summary: 'Is the API running? Says so even while the database wakes up',
    access: 'public',
    response: health,
  })
  async healthz(): Promise<Health> {
    return this.#health(await this.#databaseState());
  }

  @Endpoint({
    method: 'GET',
    path: '/readyz',
    summary: 'Can the API do useful work? 503 until the database answers',
    access: 'public',
    response: health,
  })
  async readyz(@Res({ passthrough: true }) response: Response): Promise<Health> {
    const db = await this.#databaseState();
    if (db !== 'ok') response.status(503);
    return this.#health(db);
  }

  #health(db: Health['db']): Health {
    return { status: 'ok', db, version: this.#version };
  }

  async #databaseState(): Promise<Health['db']> {
    const ping = this.#database.ping().then(
      () => 'ok' as const,
      () => 'waking' as const,
    );
    const timeout = new Promise<'waking'>((resolve) => {
      setTimeout(resolve, PING_WAIT_MS, 'waking').unref();
    });
    return Promise.race([ping, timeout]);
  }
}
