import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { FileStorage } from '../evidence/storage.ts';
import { Problem } from '../problem.ts';
import { adoptionsOf, contentOf } from '../publishing/papers.service.ts';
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
  /** Tells the job that makes the PDFs of papers to look. */
  renderPapers: () => void;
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
      const cheers = (
        await sql<{ given: unknown }>`SELECT export_cheers(${userId}) AS given`.execute(trx)
      ).rows[0]?.given;
      await writeAudit(trx, {
        action: 'data.exported',
        actorId: admin.userId,
        target: { type: 'user', id: userId },
        address,
      });
      return { ...rows[0].data, ...(await publishedBy(trx, userId)), cheers };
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
      // First, so that nobody reads their papers from this moment on.
      await sql`SELECT erase_published(${userId})`.execute(trx);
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
    this.#parts.renderPapers();
  }
}

/** Their papers, and what they showed. Links are left out, because they would still work. */
async function publishedBy(trx: Transaction<DB>, userId: string) {
  const papers = await trx
    .selectFrom('publications')
    .where('author_id', '=', userId)
    .orderBy('created_at')
    .select(['id', 'title', 'status', 'visibility', 'content', 'created_at', 'published_at'])
    .select(['change_request', 'keep_anonymised_copy'])
    .execute();
  const shown = await trx
    .selectFrom('portfolio_items as i')
    .innerJoin('portfolios as p', 'p.id', 'i.portfolio_id')
    .innerJoin('artifacts as a', 'a.id', 'i.artifact_id')
    .where('p.student_id', '=', userId)
    .select(['a.title', 'i.consent_at'])
    .execute();
  const adoptions = await adoptionsOf(
    trx,
    papers.map(({ id }) => id),
  );
  return {
    papers: papers.map((paper) => {
      const { parts, references } = contentOf(paper);
      return {
        title: paper.title,
        status: paper.status,
        whoCanRead: paper.visibility,
        keepsCopyWithoutName: paper.keep_anonymised_copy,
        changeRequest: paper.change_request,
        sentAt: paper.created_at,
        publishedAt: paper.published_at,
        parts,
        references,
        usedByRcil: (adoptions.get(paper.id) ?? []).map(({ kind, title, adoptedOn }) => ({
          kind,
          title,
          on: adoptedOn,
        })),
      };
    }),
    onPortfolio: shown.map(({ title, consent_at }) => ({ title, agreedAt: consent_at })),
  };
}
