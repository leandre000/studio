import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { Database } from '../database.ts';
import type { FileQueue, WaitingFile } from './checker.ts';

/** Versions of evidence that wait for their check. */
export const evidenceQueue = (database: Database): FileQueue => ({
  claim: async (minutes) => {
    const { rows } = await database.as('system', (trx) =>
      sql<WaitingFile>`
        UPDATE artifact_versions v
           SET check_attempts = check_attempts + 1,
               next_check_at = now() + make_interval(mins => ${minutes})
          FROM artifacts a
         WHERE a.id = v.artifact_id
           AND v.id = (SELECT id FROM artifact_versions
                        WHERE state = 'checking' AND next_check_at <= now()
                        ORDER BY next_check_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING v.id, v.file_type, v.size_bytes, v.storage_key, v.check_attempts,
                  a.keep_location`.execute(trx),
    );
    return rows[0];
  },

  tryAgainIn: async (id, seconds) => {
    await database.as('system', (trx) =>
      trx
        .updateTable('artifact_versions')
        .set({ next_check_at: sql<Date>`now() + make_interval(secs => ${seconds})` })
        .where('id', '=', id)
        .execute(),
    );
  },

  accept: (id, key, file, scanned) =>
    database.as('system', async (trx) => {
      const version = await trx
        .updateTable('artifact_versions')
        .set({
          state: 'ready',
          storage_key: key,
          file_type: file.type,
          size_bytes: file.bytes.length,
          sha256: createHash('sha256').update(file.bytes).digest(),
          preview: file.preview && JSON.stringify(file.preview),
          geo: file.geo && JSON.stringify(file.geo),
          ...(scanned && { scanned_at: sql<Date>`now()` }),
        })
        .where('id', '=', id)
        .returning(['artifact_id', 'version_no'])
        .executeTakeFirstOrThrow();
      // An older version can finish after a newer one.
      const changed = await trx
        .updateTable('artifacts')
        .set({
          // Work that waits for a reviewer keeps waiting, now with the newer file.
          status: sql<string>`CASE status WHEN 'under_review' THEN status ELSE 'draft' END`,
          current_version: version.version_no,
        })
        .where('id', '=', version.artifact_id)
        .where((or) =>
          or.or([
            or('status', 'in', ['uploading', 'quarantined']),
            or('current_version', '<', version.version_no),
          ]),
        )
        .returning('id')
        .executeTakeFirst();
      if (!changed) return;
      await trx
        .updateTable('review_items')
        .set({ version_no: version.version_no })
        .where('artifact_id', '=', version.artifact_id)
        .where('decided_at', 'is', null)
        .execute();
    }),

  reject: (id, reason) =>
    database.as('system', async (trx) => {
      const version = await trx
        .updateTable('artifact_versions')
        .set({ state: 'rejected', rejected_reason: reason })
        .where('id', '=', id)
        .returning('artifact_id')
        .executeTakeFirst();
      if (!version) return;
      // A new version that is refused changes nothing about the one before it.
      await trx
        .updateTable('artifacts')
        .set({ status: 'quarantined' })
        .where('id', '=', version.artifact_id)
        .where('status', '=', 'uploading')
        .execute();
    }),

  msUntilNext: async () => {
    const { rows } = await database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(next_check_at) - now())::float * 1000 AS wait
          FROM artifact_versions WHERE state = 'checking'`.execute(trx),
    );
    return rows[0]?.wait ?? null;
  },
});
