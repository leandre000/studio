import { createHash } from 'node:crypto';
import type { FileType, Rejection } from '@studio/shared';
import { sql } from 'kysely';
import type { Logger } from 'pino';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { JobLoop } from '../job-loop.ts';
import { checkFile, type CheckedFile } from './file-check.ts';
import { Rejected } from './rejected.ts';
import type { MalwareScanner } from './scanner.ts';
import type { FileStorage } from './storage.ts';

const MAX_ATTEMPTS = 5;
/** Longer than a check can take, so that nobody else starts on the same file. */
const CLAIM_MINUTES = 5;

interface Parts {
  database: Database;
  logger: Logger;
  storage: FileStorage | undefined;
  scanner: MalwareScanner | undefined;
}

interface Claimed {
  id: string;
  artifact_id: string;
  version_no: number;
  file_type: FileType;
  size_bytes: string;
  storage_key: string;
  check_attempts: number;
  keep_location: boolean;
}

export const smallKey = (key: string): string => `${key}-small`;

/** Checks files that students uploaded, before anyone else can see them (TDB 2.3 B). */
export class EvidenceChecker extends JobLoop {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    super('checking files', parts.logger);
    this.#parts = parts;
  }

  protected get canRun(): boolean {
    return this.#parts.storage !== undefined;
  }

  protected async doNext(): Promise<boolean> {
    const { storage, logger } = this.#parts;
    const version = await this.#claim();
    if (!version || !storage) return false;
    try {
      await this.#check(version, storage);
    } catch (error) {
      if (error instanceof Rejected) {
        await this.#reject(version, error.reason);
      } else if (version.check_attempts >= MAX_ATTEMPTS) {
        logger.error({ err: error, versionId: version.id }, 'gave up checking a file');
        await this.#reject(version, 'check_failed');
      } else {
        logger.warn({ err: error, versionId: version.id }, 'could not check a file yet');
        await this.#tryAgainLater(version);
        return true;
      }
    }
    // What the student sent is not needed any more, whatever came out.
    await storage.remove(version.storage_key).catch((error: unknown) => {
      logger.warn({ err: error, versionId: version.id }, 'could not remove an upload');
    });
    return true;
  }

  protected async msUntilNext(): Promise<number | null> {
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(next_check_at) - now())::float * 1000 AS wait
          FROM artifact_versions WHERE state = 'checking'`.execute(trx),
    );
    return rows[0]?.wait ?? null;
  }

  async #claim(): Promise<Claimed | undefined> {
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<Claimed>`
        UPDATE artifact_versions v
           SET check_attempts = check_attempts + 1,
               next_check_at = now() + make_interval(mins => ${CLAIM_MINUTES})
          FROM artifacts a
         WHERE a.id = v.artifact_id
           AND v.id = (SELECT id FROM artifact_versions
                        WHERE state = 'checking' AND next_check_at <= now()
                        ORDER BY next_check_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING v.id, v.artifact_id, v.version_no, v.file_type, v.size_bytes, v.storage_key,
                  v.check_attempts, a.keep_location`.execute(trx),
    );
    return rows[0];
  }

  async #tryAgainLater({ id, check_attempts }: Claimed): Promise<void> {
    await this.#parts.database.as('system', (trx) =>
      trx
        .updateTable('artifact_versions')
        .set({ next_check_at: sql<Date>`now() + make_interval(secs => ${check_attempts * 15})` })
        .where('id', '=', id)
        .execute(),
    );
  }

  async #check(version: Claimed, storage: FileStorage): Promise<void> {
    // The size first, so that a file that is too large is never loaded.
    const size = await storage.size(version.storage_key);
    const promised = Number(version.size_bytes);
    if (size === null || size < promised) throw new Rejected('missing');
    if (size > promised) throw new Rejected('too_large');
    const sent = await storage.read(version.storage_key);

    const { scanner } = this.#parts;
    if (scanner && !(await scanner.isClean(sent))) throw new Rejected('malware');
    const file = await checkFile(sent, version.file_type, {
      keepLocation: version.keep_location,
    });

    // Under a new key: the student's upload link could still replace what is under the old one.
    const key = `files/${newId()}`;
    await storage.write(key, file.bytes, file.contentType);
    if (file.small) await storage.write(smallKey(key), file.small, 'image/webp');
    await this.#accept(version, key, file, scanner !== undefined);
  }

  async #accept(version: Claimed, key: string, file: CheckedFile, scanned: boolean): Promise<void> {
    await this.#parts.database.as('system', async (trx) => {
      await trx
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
        .where('id', '=', version.id)
        .execute();
      // An older version can finish after a newer one.
      await trx
        .updateTable('artifacts')
        .set({ status: 'draft', current_version: version.version_no })
        .where('id', '=', version.artifact_id)
        .where((or) =>
          or.or([
            or('status', 'in', ['uploading', 'quarantined']),
            or('current_version', '<', version.version_no),
          ]),
        )
        .execute();
    });
  }

  async #reject(version: Claimed, reason: Rejection): Promise<void> {
    await this.#parts.database.as('system', async (trx) => {
      await trx
        .updateTable('artifact_versions')
        .set({ state: 'rejected', rejected_reason: reason })
        .where('id', '=', version.id)
        .execute();
      // A new version that is refused changes nothing about the one before it.
      await trx
        .updateTable('artifacts')
        .set({ status: 'quarantined' })
        .where('id', '=', version.artifact_id)
        .where('status', '=', 'uploading')
        .execute();
    });
  }
}
