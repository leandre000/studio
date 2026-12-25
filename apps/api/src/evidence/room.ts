import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';
import { Problem } from '../problem.ts';
import { settingsIn } from '../settings/settings.ts';

const MB = 1024 * 1024;

const tooLarge = (most: number) =>
  new Problem('FILE_REJECTED', { detail: `Files can be up to ${most} MB` });

/** Before the storage plan is full, new files are refused here, with words. */
async function expectStudioRoom(
  trx: Transaction<DB>,
  size: number,
  studioMb: number,
): Promise<void> {
  const { rows } = await sql<{ used: string }>`
    SELECT coalesce(sum(bytes), 0) AS used FROM files_used()`.execute(trx);
  if (Number(rows[0]?.used) + size > studioMb * MB) {
    throw new Problem('FILE_REJECTED', {
      detail: 'The studio has no room for more files. Please tell your teacher or an administrator',
    });
  }
}

/** One file of a student: not too large, and with the others not too much. */
export async function expectStudentRoom(
  trx: Transaction<DB>,
  userId: string,
  size: number,
): Promise<void> {
  const { evidenceMb, studentMb, studioMb } = (await settingsIn(trx)).files;
  if (size > evidenceMb * MB) throw tooLarge(evidenceMb);
  const { used } = await trx
    .selectFrom('artifact_versions as v')
    .innerJoin('artifacts as a', 'a.id', 'v.artifact_id')
    .where('a.owner_id', '=', userId)
    .where('a.deleted_at', 'is', null)
    .where('v.file_gone_at', 'is', null)
    .where('v.state', '<>', 'rejected')
    .select(sql<string>`coalesce(sum(v.size_bytes), 0)`.as('used'))
    .executeTakeFirstOrThrow();
  if (Number(used) + size > studentMb * MB) {
    throw new Problem('FILE_REJECTED', {
      detail: `All your files together can be up to ${studentMb} MB. Remove what you do not need, or ask an administrator for more`,
    });
  }
  await expectStudioRoom(trx, size, studioMb);
}

/** One teaching file. */
export async function expectTeachingRoom(trx: Transaction<DB>, size: number): Promise<void> {
  const { resourceMb, studioMb } = (await settingsIn(trx)).files;
  if (size > resourceMb * MB) throw tooLarge(resourceMb);
  await expectStudioRoom(trx, size, studioMb);
}
