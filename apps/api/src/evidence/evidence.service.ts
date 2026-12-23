import type { DB } from '@studio/db';
import {
  fileTypeOf,
  isPicture,
  type ArtifactStatus,
  type CourseCode,
  type FileType,
  type Rejection,
  type VersionState,
} from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { smallKey } from './checker.ts';
import type { Preview } from './file-check.ts';
import type {
  AboutArtifact,
  Artifact,
  ArtifactDetail,
  ArtifactVersion,
  Coverage,
  EvidenceList,
  NewArtifact,
  NewFile,
  Upload,
} from './evidence.controller.ts';
import type { MalwareScanner } from './scanner.ts';
import type { FileStorage } from './storage.ts';

interface Parts {
  database: Database;
  storage: FileStorage | undefined;
  scanner: MalwareScanner | undefined;
  testDataOnly: boolean;
  /** Tells the job that checks files to look. */
  checkFiles: () => void;
}

const artifacts = (trx: Transaction<DB>) =>
  trx
    .selectFrom('artifacts as a')
    .innerJoin('enrollments as e', 'e.id', 'a.enrollment_id')
    .innerJoin('course_versions as cv', 'cv.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'cv.course_id')
    .where('a.deleted_at', 'is', null)
    .select((eb) => [
      'a.id',
      'a.owner_id',
      'c.code',
      'a.title',
      'a.description',
      sql<string | null>`a.captured_on::text`.as('captured_on'),
      'a.keep_location',
      'a.status',
      'a.current_version',
      'a.verified_version',
      'a.updated_at',
      // In the same query, or a check that ends in between would show half of its result.
      jsonArrayFrom(
        eb
          .selectFrom('artifact_versions as v')
          .whereRef('v.artifact_id', '=', 'a.id')
          .orderBy('v.version_no', 'desc')
          .select([
            'v.version_no',
            'v.file_name',
            'v.file_type',
            'v.size_bytes',
            'v.storage_key',
            'v.state',
            'v.rejected_reason',
            'v.preview',
            'v.geo',
            sql<string>`v.created_at`.as('created_at'),
          ]),
      ).as('versions'),
      jsonArrayFrom(
        eb
          .selectFrom('evidence_links as l')
          .innerJoin('outcomes as o', 'o.id', 'l.outcome_id')
          .whereRef('l.artifact_id', '=', 'a.id')
          .orderBy('o.code')
          .select(['o.id', 'o.code', 'o.title']),
      ).as('outcomes'),
    ]);
type ArtifactRow = Awaited<ReturnType<ReturnType<typeof artifacts>['execute']>>[number];
type VersionRow = ArtifactRow['versions'][number];

const versionFrom = (row: VersionRow): ArtifactVersion => ({
  versionNo: row.version_no,
  fileName: row.file_name,
  // The database only accepts these values.
  fileType: row.file_type as FileType,
  size: Number(row.size_bytes),
  state: row.state as VersionState,
  rejectedReason: row.rejected_reason as Rejection | null,
  createdAt: new Date(row.created_at).toISOString(),
});

/** The name the student gave, with the ending of what the file is now. */
const downloadName = (fileName: string, type: string) =>
  `${fileName.replace(/\.[^.]*$/, '')}.${type}`;

export class EvidenceService {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  async list(identity: Identity): Promise<EvidenceList> {
    const found = await this.#parts.database.as(identity, (trx) =>
      artifacts(trx)
        .where('a.owner_id', '=', identity.userId)
        .orderBy('a.created_at', 'desc')
        .execute(),
    );
    // The board asks again while a file is being checked. If the check was cut off, this
    // starts it again.
    if (found.some(({ versions }) => versions.some(({ state }) => state === 'checking'))) {
      this.#parts.checkFiles();
    }
    return {
      uploadsOpen: this.#storageForUploads() !== undefined,
      testDataOnly: this.#parts.testDataOnly,
      artifacts: await Promise.all(found.map((row) => this.#artifactFrom(row))),
    };
  }

  async read(identity: Identity, id: string): Promise<ArtifactDetail> {
    const row = await this.#parts.database.as(identity, (trx) =>
      artifacts(trx).where('a.id', '=', id).executeTakeFirst(),
    );
    if (!row) throw new Problem('NOT_FOUND');
    return {
      ...(await this.#artifactFrom(row)),
      mine: row.owner_id === identity.userId,
      versions: row.versions.map(versionFrom),
    };
  }

  async start(identity: Identity, { file, ...about }: NewArtifact): Promise<Upload> {
    const storage = await this.#openForUploads();
    const type = this.#acceptedType(file);
    const id = newId();
    const key = `incoming/${newId()}`;
    await this.#parts.database.as(identity, async (trx) => {
      const enrollmentId = await this.#enrollmentFor(trx, identity, about.outcomeIds);
      await trx
        .insertInto('artifacts')
        .values({
          id,
          owner_id: identity.userId,
          enrollment_id: enrollmentId,
          title: about.title,
          description: about.description,
          captured_on: about.capturedOn,
          keep_location: about.keepLocation,
        })
        .execute();
      await this.#link(trx, id, about.outcomeIds);
      await this.#addVersion(trx, id, 1, file, type, key);
    });
    return { id, versionNo: 1, ...(await this.#linkFor(storage, key, file)) };
  }

  async replace(identity: Identity, id: string, file: NewFile): Promise<Upload> {
    const storage = await this.#openForUploads();
    const type = this.#acceptedType(file);
    const key = `incoming/${newId()}`;
    const versionNo = await this.#parts.database.as(identity, async (trx) => {
      await this.#own(trx, identity, id);
      const last = await trx
        .selectFrom('artifact_versions')
        .where('artifact_id', '=', id)
        .select((eb) => eb.fn.max('version_no').as('no'))
        .executeTakeFirstOrThrow();
      const next = last.no + 1;
      await this.#addVersion(trx, id, next, file, type, key);
      return next;
    });
    return { id, versionNo, ...(await this.#linkFor(storage, key, file)) };
  }

  async confirm(identity: Identity, id: string): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      await this.#own(trx, identity, id);
      await trx
        .updateTable('artifact_versions')
        .set({ state: 'checking', next_check_at: sql<Date>`now()` })
        .where('artifact_id', '=', id)
        .where('state', '=', 'uploading')
        // Saying it twice changes nothing, and an upload that was given up stays behind.
        .where('version_no', '=', (eb) =>
          eb
            .selectFrom('artifact_versions as v')
            .where('v.artifact_id', '=', id)
            .select((max) => max.fn.max('v.version_no').as('no')),
        )
        .execute();
    });
    this.#parts.checkFiles();
  }

  async describe(identity: Identity, id: string, about: AboutArtifact): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const { enrollment_id, verified_version } = await this.#own(trx, identity, id);
      const links = await trx
        .selectFrom('evidence_links')
        .where('artifact_id', '=', id)
        .select('outcome_id')
        .execute();
      const before = new Set(links.map((link) => link.outcome_id));
      const after = new Set(about.outcomeIds);
      const gone = [...before].filter((outcome) => !after.has(outcome));
      if (gone.length > 0 && verified_version !== null) {
        throw new Problem('ALREADY_VERIFIED_LOCKED', {
          detail: 'What this evidence was verified for cannot change',
        });
      }
      const enrollmentId = await this.#enrollmentFor(trx, identity, about.outcomeIds);
      if (enrollmentId !== enrollment_id) throw new Problem('NOT_FOUND');
      await trx
        .updateTable('artifacts')
        .set({
          title: about.title,
          description: about.description,
          captured_on: about.capturedOn,
        })
        .where('id', '=', id)
        .execute();
      if (gone.length > 0) {
        await trx
          .deleteFrom('evidence_links')
          .where('artifact_id', '=', id)
          .where('outcome_id', 'in', gone)
          .execute();
      }
      await this.#link(
        trx,
        id,
        [...after].filter((outcome) => !before.has(outcome)),
      );
    });
  }

  async remove(identity: Identity, id: string): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const { verified_version, status } = await this.#own(trx, identity, id);
      if (verified_version !== null) throw new Problem('ALREADY_VERIFIED_LOCKED');
      if (status === 'under_review') {
        throw new Problem('ALREADY_VERIFIED_LOCKED', {
          detail: 'This is being reviewed, so it cannot be removed now',
        });
      }
      await trx
        .updateTable('artifacts')
        .set({ deleted_at: sql<Date>`now()` })
        .where('id', '=', id)
        .execute();
    });
  }

  async download(identity: Identity, id: string, versionNo: number | undefined): Promise<string> {
    const { storage } = this.#parts;
    if (!storage) throw new Problem('FEATURE_DISABLED');
    const version = await this.#parts.database.as(identity, (trx) =>
      trx
        .selectFrom('artifact_versions as v')
        .innerJoin('artifacts as a', 'a.id', 'v.artifact_id')
        .where('a.id', '=', id)
        .where('a.deleted_at', 'is', null)
        .where('v.state', '=', 'ready')
        .where('v.version_no', '=', versionNo ?? sql<number>`a.current_version`)
        .select(['v.storage_key', 'v.file_name', 'v.file_type'])
        .executeTakeFirst(),
    );
    if (!version) throw new Problem('NOT_FOUND');
    return storage.downloadLink(
      version.storage_key,
      downloadName(version.file_name, version.file_type),
    );
  }

  async coverage(identity: Identity, course: CourseCode): Promise<Coverage> {
    const rows = await this.#parts.database.as(identity, (trx) =>
      trx
        .selectFrom('enrollments as e')
        .innerJoin('course_versions as cv', 'cv.id', 'e.course_version_id')
        .innerJoin('courses as c', 'c.id', 'cv.course_id')
        .innerJoin('modules as m', 'm.course_version_id', 'cv.id')
        .innerJoin('outcomes as o', 'o.module_id', 'm.id')
        .leftJoin('evidence_links as l', 'l.outcome_id', 'o.id')
        .leftJoin('artifacts as a', (join) =>
          join
            .onRef('a.id', '=', 'l.artifact_id')
            .on('a.owner_id', '=', identity.userId)
            .on('a.deleted_at', 'is', null)
            .on('a.status', 'not in', ['uploading', 'quarantined']),
        )
        .where('e.user_id', '=', identity.userId)
        .where('c.code', '=', course)
        .groupBy(['o.id', 'm.id'])
        .orderBy('m.position')
        .orderBy('o.code')
        .select((eb) => [
          'o.id',
          'o.code',
          'o.title',
          'o.required',
          'm.title as module_title',
          eb.cast<number>(eb.fn.count('a.id'), 'integer').as('evidence'),
          eb.cast<number>(eb.fn.count('a.verified_version'), 'integer').as('verified'),
        ])
        .execute(),
    );
    if (rows.length === 0) throw new Problem('NOT_FOUND');
    return {
      outcomes: rows.map((row) => ({
        id: row.id,
        code: row.code,
        title: row.title,
        moduleTitle: row.module_title,
        required: row.required,
        evidenceCount: row.evidence,
        state: row.verified > 0 ? 'verified' : row.evidence > 0 ? 'has_evidence' : 'empty',
      })),
    };
  }

  /** Uploads need a place for the files, and a scanner unless there is only test data. */
  #storageForUploads(): FileStorage | undefined {
    const { storage, scanner, testDataOnly } = this.#parts;
    return scanner || testDataOnly ? storage : undefined;
  }

  async #openForUploads(): Promise<FileStorage> {
    const storage = this.#storageForUploads();
    const { scanner } = this.#parts;
    if (!storage || (scanner && !(await scanner.answers()))) {
      throw new Problem('FEATURE_DISABLED', {
        detail: 'Files cannot be uploaded right now. Please try again later',
      });
    }
    return storage;
  }

  #acceptedType({ name }: NewFile): FileType {
    const type = fileTypeOf(name);
    if (!type) {
      throw new Problem('FILE_REJECTED', { detail: 'This type of file is not accepted' });
    }
    return type;
  }

  async #linkFor(storage: FileStorage, key: string, { size }: NewFile) {
    const { url, expiresAt } = await storage.uploadLink(key, size);
    return { url, expiresAt: expiresAt.toISOString() };
  }

  /** Evidence belongs to one course, so all its outcomes must be of one the person has joined. */
  async #enrollmentFor(
    trx: Transaction<DB>,
    { userId }: Identity,
    outcomeIds: string[],
  ): Promise<string> {
    const wanted = new Set(outcomeIds);
    const rows = await trx
      .selectFrom('outcomes as o')
      .innerJoin('modules as m', 'm.id', 'o.module_id')
      .innerJoin('enrollments as e', 'e.course_version_id', 'm.course_version_id')
      .where('o.id', 'in', [...wanted])
      .where('e.user_id', '=', userId)
      .select('e.id')
      .execute();
    const [first] = rows;
    if (!first || rows.length !== wanted.size || rows.some(({ id }) => id !== first.id)) {
      throw new Problem('NOT_FOUND');
    }
    return first.id;
  }

  async #link(trx: Transaction<DB>, id: string, outcomeIds: string[]): Promise<void> {
    if (outcomeIds.length === 0) return;
    await trx
      .insertInto('evidence_links')
      .values([...new Set(outcomeIds)].map((outcome_id) => ({ artifact_id: id, outcome_id })))
      .execute();
  }

  async #addVersion(
    trx: Transaction<DB>,
    artifactId: string,
    versionNo: number,
    file: NewFile,
    type: FileType,
    key: string,
  ): Promise<void> {
    await trx
      .insertInto('artifact_versions')
      .values({
        id: newId(),
        artifact_id: artifactId,
        version_no: versionNo,
        file_name: file.name,
        file_type: type,
        size_bytes: file.size,
        storage_key: key,
      })
      .execute();
  }

  /** Staff can read evidence, but only its owner changes it. */
  async #own(trx: Transaction<DB>, { userId }: Identity, id: string) {
    const row = await trx
      .selectFrom('artifacts')
      .where('id', '=', id)
      .where('owner_id', '=', userId)
      .where('deleted_at', 'is', null)
      .select(['enrollment_id', 'verified_version', 'status'])
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw new Problem('NOT_FOUND');
    return row;
  }

  async #artifactFrom(row: ArtifactRow): Promise<Artifact> {
    const { versions, outcomes } = row;
    const current = versions.find(({ version_no }) => version_no === row.current_version);
    if (!current) throw new Error('Evidence without its current version');
    const [newest] = versions;
    const { storage } = this.#parts;
    const showsPicture =
      storage && current.state === 'ready' && isPicture(current.file_type as FileType);
    return {
      id: row.id,
      courseCode: row.code as CourseCode,
      title: row.title,
      description: row.description,
      capturedOn: row.captured_on,
      keepLocation: row.keep_location,
      hasLocation: current.geo !== null,
      status: row.status as ArtifactStatus,
      verifiedVersion: row.verified_version,
      current: versionFrom(current),
      next: newest && newest !== current ? versionFrom(newest) : null,
      preview: current.preview as Preview | null,
      pictureUrl: showsPicture
        ? await storage.downloadLink(smallKey(current.storage_key), '', true)
        : null,
      outcomes,
      updatedAt: row.updated_at.toISOString(),
    };
  }
}
