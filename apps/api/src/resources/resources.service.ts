import {
  MAX_RESOURCE_MB,
  opensHere,
  reachOf,
  type CourseCode,
  type FileType,
  type Rejection,
  type ResourceKind,
  type VersionState,
} from '@studio/shared';
import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { Uploads } from '../evidence/uploads.ts';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { NewResource, ResourceList, ResourceSlot } from './resources.controller.ts';

/** How large a file may be. An administrator can make it less than the most that fits. */
async function maxMegabytes(trx: Transaction<DB>): Promise<number> {
  const setting = await trx
    .selectFrom('settings')
    .where('key', '=', 'resources.max_mb_staff')
    .select('value')
    .executeTakeFirst();
  return Math.min(Number(setting?.value ?? MAX_RESOURCE_MB), MAX_RESOURCE_MB);
}

/** Slides, handouts and data for a module (FR-EVD-012). Who sees what is up to the database. */
export class ResourcesService {
  readonly #database: Database;
  readonly #uploads: Uploads;

  constructor(database: Database, uploads: Uploads) {
    this.#database = database;
    this.#uploads = uploads;
  }

  async list(identity: Identity, moduleId: string | undefined): Promise<ResourceList> {
    const { rows, most } = await this.#database.as(identity, async (trx) => ({
      most: await maxMegabytes(trx),
      rows: await trx
        .selectFrom('teaching_resources as r')
        .innerJoin('modules as m', 'm.id', 'r.module_id')
        .innerJoin('course_versions as v', 'v.id', 'm.course_version_id')
        .innerJoin('courses as c', 'c.id', 'v.course_id')
        .where('r.deleted_at', 'is', null)
        // An upload that was given up is of no use to anyone else.
        .where((or) =>
          or.or([or('r.state', '=', 'ready'), or('uploader_id', '=', identity.userId)]),
        )
        .$if(moduleId !== undefined, (query) => query.where('m.id', '=', moduleId ?? ''))
        .select([
          'r.id',
          'r.title',
          'r.kind',
          'r.file_type',
          'r.size_bytes',
          'r.state',
          'r.rejected_reason',
          'r.uploader_id',
          'r.created_at',
          'c.code',
          'v.version_no',
          'v.status',
          'm.id as module_id',
          'm.title as module_title',
          'm.position',
        ])
        .orderBy('c.sequence_no')
        .orderBy('v.version_no', 'desc')
        .orderBy('m.position')
        .orderBy('r.created_at')
        .execute(),
    }));
    // If a check was cut off, this starts it again.
    if (rows.some(({ state }) => state === 'checking')) this.#uploads.check();
    const reach = reachOf(identity.roles, 'resource.manage');
    return {
      uploadsOpen: this.#uploads.areOpen,
      testDataOnly: this.#uploads.testDataOnly,
      maxMegabytes: most,
      resources: rows.map((row) => ({
        id: row.id,
        title: row.title,
        // The database only accepts these values.
        kind: row.kind as ResourceKind,
        fileType: row.file_type as FileType,
        size: Number(row.size_bytes),
        state: row.state as VersionState,
        rejectedReason: row.rejected_reason as Rejection | null,
        courseCode: row.code as CourseCode,
        earlierVersion: row.status === 'retired' ? row.version_no : null,
        moduleId: row.module_id,
        moduleTitle: row.module_title,
        modulePosition: row.position,
        canRemove:
          reach.includes('any') || (reach.length > 0 && row.uploader_id === identity.userId),
        createdAt: row.created_at.toISOString(),
      })),
    };
  }

  async start(
    identity: Identity,
    { title, kind, moduleId, file }: NewResource,
  ): Promise<ResourceSlot> {
    await this.#uploads.expectOpen();
    const type = this.#uploads.typeOf(file.name);
    const id = newId();
    const key = `incoming/${newId()}`;
    await this.#database.as(identity, async (trx) => {
      const most = await maxMegabytes(trx);
      if (file.size > most * 1024 * 1024) {
        throw new Problem('FILE_REJECTED', { detail: `Files can be up to ${most} MB` });
      }
      const module = await trx
        .selectFrom('modules as m')
        .innerJoin('course_versions as v', 'v.id', 'm.course_version_id')
        .where('m.id', '=', moduleId)
        // A draft gets the files of the version before it when it is published.
        .where('v.status', '<>', 'draft')
        .select('m.id')
        .executeTakeFirst();
      if (!module) throw new Problem('NOT_FOUND');
      await trx
        .insertInto('teaching_resources')
        .values({
          id,
          uploader_id: identity.userId,
          module_id: moduleId,
          title,
          kind,
          file_name: file.name,
          file_type: type,
          size_bytes: file.size,
          storage_key: key,
        })
        .execute();
    });
    return { id, ...(await this.#uploads.linkFor(key, file.size)) };
  }

  async confirm(identity: Identity, id: string): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const own = await trx
        .selectFrom('teaching_resources')
        .where('id', '=', id)
        .where('uploader_id', '=', identity.userId)
        .where('deleted_at', 'is', null)
        .select('id')
        .executeTakeFirst();
      if (!own) throw new Problem('NOT_FOUND');
      // Saying it twice changes nothing.
      await trx
        .updateTable('teaching_resources')
        .set({ state: 'checking', next_check_at: sql<Date>`now()` })
        .where('id', '=', id)
        .where('state', '=', 'uploading')
        .execute();
    });
    this.#uploads.check();
  }

  async download(identity: Identity, id: string, show: boolean): Promise<string> {
    const file = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('teaching_resources')
        .where('id', '=', id)
        .where('state', '=', 'ready')
        .where('deleted_at', 'is', null)
        .select(['storage_key', 'file_name', 'file_type'])
        .executeTakeFirst(),
    );
    if (!file || (show && !opensHere(file.file_type as FileType))) throw new Problem('NOT_FOUND');
    return this.#uploads.downloadLink(file, show);
  }

  async remove(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      // The database lets nobody change a file who may not take it away.
      const removed = await trx
        .updateTable('teaching_resources')
        .set({ deleted_at: sql<Date>`now()` })
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (!removed) throw new Problem('NOT_FOUND');
      await writeAudit(trx, {
        action: 'resource.removed',
        actorId: identity.userId,
        target: { type: 'teaching_resource', id },
        address,
      });
    });
  }
}
