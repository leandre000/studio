import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { Database } from '../database.ts';
import type { FileQueue, WaitingFile } from '../evidence/checker.ts';

/** Teaching files that wait for their check. */
export const resourceQueue = (database: Database): FileQueue => ({
  claim: async (minutes) => {
    const { rows } = await database.as('system', (trx) =>
      sql<WaitingFile>`
        UPDATE teaching_resources
           SET check_attempts = check_attempts + 1,
               next_check_at = now() + make_interval(mins => ${minutes})
         WHERE id = (SELECT id FROM teaching_resources
                      WHERE state = 'checking' AND next_check_at <= now()
                      ORDER BY next_check_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, file_type, size_bytes, storage_key, check_attempts,
                  false AS keep_location`.execute(trx),
    );
    return rows[0];
  },

  tryAgainIn: async (id, seconds) => {
    await database.as('system', (trx) =>
      trx
        .updateTable('teaching_resources')
        .set({ next_check_at: sql<Date>`now() + make_interval(secs => ${seconds})` })
        .where('id', '=', id)
        .execute(),
    );
  },

  accept: async (id, key, file, scanned) => {
    await database.as('system', (trx) =>
      trx
        .updateTable('teaching_resources')
        .set({
          state: 'ready',
          storage_key: key,
          file_type: file.type,
          size_bytes: file.bytes.length,
          sha256: createHash('sha256').update(file.bytes).digest(),
          ...(scanned && { scanned_at: sql<Date>`now()` }),
        })
        .where('id', '=', id)
        .execute(),
    );
  },

  reject: async (id, reason) => {
    await database.as('system', (trx) =>
      trx
        .updateTable('teaching_resources')
        .set({ state: 'rejected', rejected_reason: reason })
        .where('id', '=', id)
        .execute(),
    );
  },

  msUntilNext: async () => {
    const { rows } = await database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(next_check_at) - now())::float * 1000 AS wait
          FROM teaching_resources WHERE state = 'checking'`.execute(trx),
    );
    return rows[0]?.wait ?? null;
  },
});
