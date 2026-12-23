import { sql } from 'kysely';
import type { Logger } from 'pino';
import type { Database } from '../database.ts';
import type { FileStorage } from '../evidence/storage.ts';
import { JobLoop } from '../job-loop.ts';

/** Longer than removing one can take, so that nobody else starts on the same file. */
const CLAIM_MINUTES = 5;
const MAX_WAIT_MINUTES = 24 * 60;

interface Parts {
  database: Database;
  storage: FileStorage | undefined;
  logger: Logger;
}

/** Removes the files of people who were erased. It never gives up on one. */
export class FileRemover extends JobLoop {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    super('removing files', parts.logger);
    this.#parts = parts;
  }

  protected get canRun(): boolean {
    return this.#parts.storage !== undefined;
  }

  protected async doNext(): Promise<boolean> {
    const { database, storage, logger } = this.#parts;
    if (!storage) return false;
    const { rows } = await database.as('system', (trx) =>
      sql<{ key: string; attempts: number }>`
        UPDATE files_to_remove
           SET attempts = attempts + 1,
               next_attempt_at = now() + make_interval(mins =>
                 least(${CLAIM_MINUTES} * 2 ^ least(attempts, 10), ${MAX_WAIT_MINUTES})::int)
         WHERE storage_key = (SELECT storage_key FROM files_to_remove
                               WHERE next_attempt_at <= now()
                               ORDER BY next_attempt_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING storage_key AS key, attempts`.execute(trx),
    );
    const [file] = rows;
    if (!file) return false;
    try {
      await storage.remove(file.key);
    } catch (error) {
      logger.warn({ err: error, attempts: file.attempts }, 'could not remove a file yet');
      return true;
    }
    await database.as('system', (trx) =>
      trx.deleteFrom('files_to_remove').where('storage_key', '=', file.key).execute(),
    );
    return true;
  }

  protected async msUntilNext(): Promise<number | null> {
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(next_attempt_at) - now())::float * 1000 AS wait
          FROM files_to_remove`.execute(trx),
    );
    return rows[0]?.wait ?? null;
  }
}
