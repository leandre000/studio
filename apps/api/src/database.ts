import type { DB } from '@studio/db';
import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import { Pool } from 'pg';
import type { Logger } from 'pino';
import type { Identity } from './request-context.ts';

/** Background jobs act as `system`, which no person can be. `null` is nobody signed in. */
export type Actor = Identity | 'system' | null;

export class Database {
  readonly #kysely: Kysely<DB>;

  constructor(url: string, poolMax: number, logger: Logger) {
    const pool = new Pool({
      connectionString: url,
      max: poolMax,
      // A sleeping free-plan database takes several seconds to wake.
      connectionTimeoutMillis: 15_000,
      idleTimeoutMillis: 30_000,
    });
    // Without a listener, losing an idle connection would stop the process.
    pool.on('error', (error) => {
      logger.warn({ err: error }, 'idle database connection lost');
    });
    this.#kysely = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
  }

  /**
   * The only way to query. It tells the database who is asking, for this
   * transaction alone, and row-level security does the rest (TDB 4.4).
   */
  async as<T>(actor: Actor, work: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
    const userId = actor === 'system' ? '' : (actor?.userId ?? '');
    const roles = actor === 'system' ? 'system' : (actor?.roles.join(',') ?? '');
    return this.#kysely.transaction().execute(async (trx) => {
      // Compiling the access rules of a big list takes PostgreSQL 5 seconds, and saves none.
      await sql`SELECT set_config('app.user_id', ${userId}, true),
                       set_config('app.roles', ${roles}, true),
                       set_config('jit', 'off', true)`.execute(trx);
      return work(trx);
    });
  }

  async ping(): Promise<void> {
    await sql`SELECT 1`.execute(this.#kysely);
  }

  async close(): Promise<void> {
    await this.#kysely.destroy();
  }
}
