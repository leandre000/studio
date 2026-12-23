import { sql } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { FileStorage } from '../evidence/storage.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { PersonExport } from './privacy.controller.ts';

/** Long enough to fetch many files over a slow connection. */
const LINK_SECONDS = 60 * 60;

interface FileVersion {
  version: number;
  name: string;
  type: string;
  state: string;
  storageKey?: string;
  file?: string;
}
type Exported = Record<string, unknown> & {
  evidence: { versions: FileVersion[] | null }[] | null;
};

interface Parts {
  database: Database;
  storage: FileStorage | undefined;
  /** Tells the job that removes files to look. */
  removeFiles: () => void;
}

/** What a person may ask for about their own data, done by an administrator (FR-ADM-007). */
export class PrivacyService {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  async export(
    admin: Identity,
    userId: string,
    address: string | undefined,
  ): Promise<PersonExport> {
    const { database, storage } = this.#parts;
    const data = await database.as(admin, async (trx) => {
      const { rows } = await sql<{ data: Exported | null }>`
        SELECT export_person(${userId}) AS data`.execute(trx);
      if (!rows[0]?.data) throw new Problem('NOT_FOUND');
      await writeAudit(trx, {
        action: 'data.exported',
        actorId: admin.userId,
        target: { type: 'user', id: userId },
        address,
      });
      return rows[0].data;
    });
    const files: PersonExport['files'] = [];
    for (const [index, { versions }] of (data.evidence ?? []).entries()) {
      for (const version of versions ?? []) {
        const { storageKey, name, type, state } = version;
        delete version.storageKey;
        if (!storageKey || state !== 'ready' || !storage) continue;
        const plain = name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '_');
        version.file = `evidence/${index + 1}-v${version.version}-${plain}.${type}`;
        const url = await storage.downloadLink(storageKey, name, false, LINK_SECONDS);
        files.push({ name: version.file, url });
      }
    }
    return { data, files };
  }

  async erase(admin: Identity, userId: string, address: string | undefined): Promise<void> {
    if (userId === admin.userId) {
      throw new Problem('FORBIDDEN', { detail: 'Another administrator has to do this for you' });
    }
    await this.#parts.database.as(admin, async (trx) => {
      const { rows } = await sql<{ erased: boolean }>`
        SELECT erase_person(${userId}) AS erased`.execute(trx);
      if (!rows[0]?.erased) throw new Problem('NOT_FOUND');
      await writeAudit(trx, {
        action: 'data.erased',
        actorId: admin.userId,
        target: { type: 'user', id: userId },
        address,
      });
    });
    this.#parts.removeFiles();
  }
}
