import type { DB } from '@studio/db';
import {
  FORMER_TRAINEE,
  PUBLISHING_WORDS_VERSION,
  type AdoptionKind,
  type PaperStatus,
  type PaperVisibility,
} from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { Uploads } from '../evidence/uploads.ts';
import { newId } from '../ids.ts';
import { newToken } from '../identity/tokens.ts';
import { notify } from '../notifications/notify.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { SecretBox } from '../secret-box.ts';
import {
  compile,
  namesOf,
  stamped,
  type PaperChoice,
  type PaperContent,
  type PaperView,
} from './paper.ts';
import type { Adoption, Publishing, StaffPapers } from './papers.controller.ts';

export interface PublishingParts {
  database: Database;
  box: SecretBox;
  uploads: Uploads;
  appOrigin: string;
  /** Tells the job that makes the PDFs to look. */
  render: () => void;
}

const MOST_LISTED = 200;

export const contentOf = (row: { content: unknown }): PaperContent => row.content as PaperContent;

/** The page of a published paper, for those who may copy its link. */
export const paperPath = (
  box: SecretBox,
  { id, share_token_enc }: { id: string; share_token_enc: Buffer | null },
): string | null => (share_token_enc ? `/p/${box.open(share_token_enc, id)}` : null);

/** What a reader sees. Everything that leaves the studio about a paper comes from here. */
export async function viewOf(
  trx: Transaction<DB>,
  uploads: Uploads,
  paper: {
    title: string;
    author_id: string;
    anonymised_at: Date | null;
    published_at: Date | null;
    content: PaperContent;
  },
): Promise<PaperView> {
  const { title, content, author_id, anonymised_at, published_at } = paper;
  return {
    title,
    author: anonymised_at
      ? FORMER_TRAINEE
      : ((await namesOf(trx, [author_id])).get(author_id) ?? FORMER_TRAINEE),
    course: content.course,
    publishedAt: published_at?.toISOString() ?? null,
    parts: content.parts,
    references: content.references,
    evidence: await stamped(trx, uploads, content.evidence),
  };
}

/** Where RCIL used each of these papers, by the ID of the paper. */
export async function adoptionsOf(trx: Transaction<DB>, paperIds: string[]) {
  if (paperIds.length === 0) return new Map<string, never[]>();
  const rows = await trx
    .selectFrom('adoptions')
    .where('publication_id', 'in', paperIds)
    .orderBy('adopted_on')
    .orderBy('id')
    .select(['id', 'publication_id', 'kind', 'title', sql<string>`adopted_on::text`.as('day')])
    .execute();
  return new Map(
    [...Map.groupBy(rows, ({ publication_id }) => publication_id)].map(([paperId, all]) => [
      paperId,
      // The database only accepts these values.
      all.map(({ id, kind, title, day }) => ({
        id,
        kind: kind as AdoptionKind,
        title,
        adoptedOn: day,
      })),
    ]),
  );
}

export class PapersService {
  readonly #parts: PublishingParts;

  constructor(parts: PublishingParts) {
    this.#parts = parts;
  }

  async preview(identity: Identity, choice: PaperChoice): Promise<PaperView> {
    const { database, uploads } = this.#parts;
    const content = await database.as(identity, (trx) => compile(trx, identity.userId, choice));
    return database.as('system', (trx) =>
      viewOf(trx, uploads, {
        title: choice.title,
        content,
        author_id: identity.userId,
        anonymised_at: null,
        published_at: null,
      }),
    );
  }

  /** Makes the paper. One that staff sent back makes room for the new one. */
  async promote(
    identity: Identity,
    choice: PaperChoice,
    address: string | undefined,
  ): Promise<string> {
    const id = newId();
    await this.#parts.database.as(identity, async (trx) => {
      const content = await compile(trx, identity.userId, choice);
      const before = await trx
        .selectFrom('publications')
        .where('enrollment_id', '=', choice.enrollmentId)
        .where('status', '<>', 'revoked')
        .select(['id', 'status'])
        .forUpdate()
        .executeTakeFirst();
      if (before && before.status !== 'returned') {
        throw new Problem('CONFLICT_REVISION', {
          detail: 'There is a paper of this course already. Take it back first',
        });
      }
      if (before) await takeBack(trx, before.id);
      await trx
        .insertInto('publications')
        .values({
          id,
          author_id: identity.userId,
          enrollment_id: choice.enrollmentId,
          title: choice.title,
          content: JSON.stringify(content),
        })
        .execute();
      await writeAudit(trx, {
        action: 'publication.sent_in',
        actorId: identity.userId,
        target: { type: 'publication', id },
        address,
      });
    });
    this.#parts.render();
    return id;
  }

  async list(identity: Identity): Promise<StaffPapers> {
    const { rows, adoptions } = await this.#parts.database.as(identity, async (trx) => {
      const rows = await trx
        .selectFrom('publications as p')
        .innerJoin('users as u', 'u.id', 'p.author_id')
        .leftJoin('enrollments as e', 'e.id', 'p.enrollment_id')
        .leftJoin('cohorts as h', 'h.id', 'e.cohort_id')
        .where('p.author_id', '<>', identity.userId)
        .where('p.status', 'in', [
          'pending_approval',
          'returned',
          'approved',
          'published',
          'checking',
        ])
        .select(['p.id', 'p.title', 'p.content', 'p.status', 'p.visibility', 'p.created_at'])
        .select(['p.anonymised_at', 'u.full_name', 'h.name as cohort'])
        // What waits comes first, and of that, what has waited longest.
        .orderBy(sql`p.status IN ('pending_approval', 'checking')`, 'desc')
        .orderBy(
          sql`CASE WHEN p.status IN ('pending_approval', 'checking') THEN p.created_at END`,
          'asc',
        )
        .orderBy('p.created_at', 'desc')
        .limit(MOST_LISTED)
        .execute();
      return {
        rows,
        adoptions: await adoptionsOf(
          trx,
          rows.map(({ id }) => id),
        ),
      };
    });
    return {
      papers: rows.map((row) => ({
        id: row.id,
        title: row.title,
        author: row.anonymised_at ? FORMER_TRAINEE : row.full_name,
        course: contentOf(row).course,
        cohort: row.cohort,
        // The database only accepts these values.
        status: row.status as PaperStatus,
        visibility: row.visibility as PaperVisibility,
        sentAt: row.created_at.toISOString(),
        adoptions: adoptions.get(row.id) ?? [],
      })),
    };
  }

  async read(identity: Identity, id: string): Promise<PaperView> {
    const paper = await this.#visible(identity, id);
    return this.#parts.database.as('system', (trx) =>
      viewOf(trx, this.#parts.uploads, { ...paper, content: contentOf(paper) }),
    );
  }

  async pdf(identity: Identity, id: string): Promise<string> {
    return pdfLink(this.#parts.uploads, await this.#visible(identity, id));
  }

  async approve(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#decide(identity, id, address, async (trx, { status, title, author_id }) => {
      const isCopy = status === 'checking';
      await trx
        .updateTable('publications')
        .set(
          isCopy
            ? { status: 'published' }
            : {
                status: 'approved',
                approved_by: identity.userId,
                approved_at: sql<Date>`now()`,
              },
        )
        .where('id', '=', id)
        .execute();
      if (isCopy) return 'publication.copy_checked';
      await notify(trx, this.#parts, {
        userId: author_id,
        kind: 'paper_approved',
        title,
        about: { paperId: id, isForStaff: false },
      });
      return 'publication.approved';
    });
  }

  async return(
    identity: Identity,
    id: string,
    message: string,
    address: string | undefined,
  ): Promise<void> {
    await this.#decide(identity, id, address, async (trx, { status, title, author_id }) => {
      // Nobody is left who could change a copy without a name.
      if (status === 'checking') throw new Problem('CONFLICT_REVISION');
      await trx
        .updateTable('publications')
        .set({ status: 'returned', change_request: message })
        .where('id', '=', id)
        .execute();
      await notify(trx, this.#parts, {
        userId: author_id,
        kind: 'paper_returned',
        title,
        about: { paperId: id, isForStaff: false },
      });
      return 'publication.returned';
    });
  }

  /** Keeps what the author agreed to, each time it reaches more people (NFR-CMP-003). */
  async publish(
    identity: Identity,
    id: string,
    { visibility, keepAnonymisedCopy }: Publishing,
    address: string | undefined,
  ): Promise<string | null> {
    const { database, box } = this.#parts;
    return database.as(identity, async (trx) => {
      const paper = await trx
        .selectFrom('publications')
        .where('id', '=', id)
        .where('author_id', '=', identity.userId)
        .select(['id', 'status', 'visibility', 'published_at', 'share_token_enc'])
        .select(['keep_anonymised_copy', 'anonymised_copy_consent_at'])
        .forUpdate()
        .executeTakeFirst();
      if (!paper) throw new Problem('NOT_FOUND');
      if (paper.status !== 'approved' && paper.status !== 'published') {
        throw new Problem('PREREQUISITE_UNMET', { detail: 'Your paper is not approved yet' });
      }
      const log = (action: string) =>
        writeAudit(trx, {
          action,
          actorId: identity.userId,
          target: { type: 'publication', id },
          detail: { visibility },
          address,
        });
      if (visibility === 'private') {
        if (paper.status === 'approved') return null;
        await trx
          .updateTable('publications')
          .set({
            status: 'approved',
            visibility,
            share_token_hash: null,
            share_token_enc: null,
            keep_anonymised_copy: false,
          })
          .where('id', '=', id)
          .execute();
        await log('publication.unpublished');
        return null;
      }
      const now = sql<Date>`now()`;
      const fresh = paper.share_token_enc ? undefined : newToken();
      const saved = await trx
        .updateTable('publications')
        .set({
          status: 'published',
          visibility,
          consent_at: now,
          published_at: paper.published_at ?? now,
          keep_anonymised_copy: keepAnonymisedCopy,
          ...(keepAnonymisedCopy &&
            !paper.keep_anonymised_copy && { anonymised_copy_consent_at: now }),
          ...(fresh && {
            share_token_hash: fresh.hash,
            share_token_enc: box.seal(fresh.token, id),
          }),
        })
        .where('id', '=', id)
        .returning(['id', 'share_token_enc'])
        .executeTakeFirstOrThrow();
      const agreed = [
        ...(paper.visibility === visibility ? [] : [`paper_${visibility}`]),
        ...(keepAnonymisedCopy && !paper.keep_anonymised_copy ? ['anonymised_copy'] : []),
      ];
      await addConsents(trx, identity.userId, agreed, id);
      if (agreed.length > 0) await log('publication.published');
      return paperPath(box, saved);
    });
  }

  async revoke(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const paper = await trx
        .selectFrom('publications')
        .where('id', '=', id)
        .select(['author_id', 'status', 'title', 'anonymised_at'])
        .forUpdate()
        .executeTakeFirst();
      if (!paper) throw new Problem('NOT_FOUND');
      if (paper.status === 'revoked') return;
      const isMine = paper.author_id === identity.userId;
      if (!isMine && !identity.roles.includes('admin')) throw new Problem('FORBIDDEN');
      await takeBack(trx, id);
      await writeAudit(trx, {
        action: 'publication.revoked',
        actorId: identity.userId,
        target: { type: 'publication', id },
        address,
      });
      if (isMine || paper.anonymised_at) return;
      await notify(trx, this.#parts, {
        userId: paper.author_id,
        kind: 'paper_removed',
        title: paper.title,
        about: { paperId: id, isForStaff: false },
      });
    });
  }

  async adopt(
    identity: Identity,
    paperId: string,
    { kind, title, adoptedOn }: Adoption,
    address: string | undefined,
  ): Promise<string> {
    const id = newId();
    await this.#parts.database.as(identity, async (trx) => {
      const paper = await trx
        .selectFrom('publications')
        .where('id', '=', paperId)
        .select(['status', 'author_id'])
        .executeTakeFirst();
      if (!paper) throw new Problem('NOT_FOUND');
      if (paper.author_id === identity.userId) throw new Problem('FORBIDDEN');
      if (paper.status !== 'approved' && paper.status !== 'published') {
        throw new Problem('PREREQUISITE_UNMET', { detail: 'This paper is not approved' });
      }
      await trx
        .insertInto('adoptions')
        .values({
          id,
          publication_id: paperId,
          kind,
          title,
          adopted_on: adoptedOn,
          recorded_by: identity.userId,
        })
        .execute();
      await writeAudit(trx, {
        action: 'publication.adopted',
        actorId: identity.userId,
        target: { type: 'publication', id: paperId },
        address,
      });
    });
    return id;
  }

  async unadopt(
    identity: Identity,
    paperId: string,
    id: string,
    address: string | undefined,
  ): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const { numDeletedRows } = await trx
        .deleteFrom('adoptions')
        .where('id', '=', id)
        .where('publication_id', '=', paperId)
        .executeTakeFirst();
      if (numDeletedRows === 0n) throw new Problem('NOT_FOUND');
      await writeAudit(trx, {
        action: 'publication.adoption_removed',
        actorId: identity.userId,
        target: { type: 'publication', id: paperId },
        address,
      });
    });
  }

  /** Whoever row-level security lets read it: the author, course leads of the cohort, admins. */
  async #visible(identity: Identity, id: string) {
    const paper = await this.#parts.database.as(identity, (trx) =>
      trx
        .selectFrom('publications')
        .where('id', '=', id)
        .select(['id', 'title', 'content', 'author_id', 'anonymised_at', 'published_at', 'pdf_key'])
        .executeTakeFirst(),
    );
    if (!paper) throw new Problem('NOT_FOUND');
    return paper;
  }

  async #decide(
    identity: Identity,
    id: string,
    address: string | undefined,
    change: (
      trx: Transaction<DB>,
      paper: { status: string; title: string; author_id: string },
    ) => Promise<string>,
  ): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const paper = await trx
        .selectFrom('publications')
        .where('id', '=', id)
        .select(['status', 'title', 'author_id'])
        .forUpdate()
        .executeTakeFirst();
      if (!paper) throw new Problem('NOT_FOUND');
      if (paper.author_id === identity.userId) {
        throw new Problem('FORBIDDEN', { detail: 'You cannot decide about your own work' });
      }
      if (paper.status !== 'pending_approval' && paper.status !== 'checking') {
        throw new Problem('CONFLICT_REVISION', {
          detail: 'Somebody has decided about this paper already',
        });
      }
      await writeAudit(trx, {
        action: await change(trx, paper),
        actorId: identity.userId,
        target: { type: 'publication', id },
        address,
      });
    });
  }
}

const takeBack = (trx: Transaction<DB>, id: string) =>
  trx
    .updateTable('publications')
    .set({
      status: 'revoked',
      visibility: 'private',
      change_request: null,
      share_token_hash: null,
      share_token_enc: null,
      keep_anonymised_copy: false,
      render_at: null,
    })
    .where('id', '=', id)
    .execute();

export async function addConsents(
  trx: Transaction<DB>,
  userId: string,
  kinds: string[],
  aboutId: string,
): Promise<void> {
  if (kinds.length === 0) return;
  await trx
    .insertInto('consents')
    .values(
      kinds.map((kind) => ({
        id: newId(),
        user_id: userId,
        kind,
        document_version: PUBLISHING_WORDS_VERSION,
        about_id: aboutId,
      })),
    )
    .execute();
}

/** The file has the name of the paper, as far as file names allow. */
export async function pdfLink(
  uploads: Uploads,
  { pdf_key, title }: { pdf_key: string | null; title: string },
): Promise<string> {
  if (!pdf_key) {
    throw new Problem('NOT_FOUND', {
      detail: 'The PDF is still being made. Try again in a minute',
    });
  }
  const name = title.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 80) || 'paper';
  return uploads.downloadLink({ storage_key: pdf_key, file_name: `${name}.pdf`, file_type: 'pdf' });
}
