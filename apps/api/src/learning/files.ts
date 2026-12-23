import type { DB } from '@studio/db';
import type { FileType, Rejection, ResourceKind, VersionState } from '@studio/shared';
import type { Transaction } from 'kysely';
import type { TrackFile } from './learning.controller.ts';

/** The files of a track, oldest first. */
export async function filesOf(trx: Transaction<DB>, trackId: string): Promise<TrackFile[]> {
  const rows = await trx
    .selectFrom('teaching_resources')
    .where('track_id', '=', trackId)
    .where('deleted_at', 'is', null)
    .select(['id', 'title', 'kind', 'file_type', 'size_bytes', 'state', 'rejected_reason'])
    .orderBy('created_at')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    // The database only accepts these values.
    kind: row.kind as ResourceKind,
    fileType: row.file_type as FileType,
    size: Number(row.size_bytes),
    state: row.state as VersionState,
    rejectedReason: row.rejected_reason as Rejection | null,
  }));
}
