import { randomInt } from 'node:crypto';
import type { DB } from '@studio/db';
import type { CourseCode, PaperStatus, PaperVisibility } from '@studio/shared';
import type { Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import { isComplete, isVerified, outcomesOf } from '../home/outcomes.ts';
import { newId } from '../ids.ts';
import { newToken } from '../identity/tokens.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { staffNames } from '../review/messages.ts';
import type { MyPortfolio } from './papers.controller.ts';
import { addConsents, adoptionsOf, paperPath, type PublishingParts } from './papers.service.ts';
import { picturesOf, verifiedEvidence, writtenSections } from './paper.ts';

const FIRST = ['amber', 'bright', 'calm', 'clear', 'early', 'gentle', 'golden', 'green', 'high'];
const SECOND = ['crane', 'field', 'forest', 'hill', 'lake', 'marsh', 'papyrus', 'river', 'valley'];
const pick = (words: string[]): string => words[randomInt(words.length)] ?? '';
/** Random words, never the name. The secret is in the token beside it. */
const newSlug = (): string => `${pick(FIRST)}-${pick(SECOND)}-${randomInt(100_000, 1_000_000)}`;

export class PortfolioService {
  readonly #parts: PublishingParts;

  constructor(parts: PublishingParts) {
    this.#parts = parts;
  }

  async mine(identity: Identity): Promise<MyPortfolio> {
    const { database, box, uploads } = this.#parts;
    const { userId } = identity;
    const found = await database.as(identity, async (trx) => {
      const papers = await trx
        .selectFrom('publications')
        .where('author_id', '=', userId)
        .where('status', '<>', 'revoked')
        .orderBy('created_at', 'desc')
        .select(['id', 'enrollment_id', 'title', 'status', 'change_request', 'approved_by'])
        .select(['visibility', 'keep_anonymised_copy', 'share_token_enc'])
        .select(['created_at', 'published_at'])
        .execute();
      return {
        outcomes: await outcomesOf(trx, userId).execute(),
        sections: await writtenSections(trx, userId).execute(),
        evidence: await verifiedEvidence(trx, { ownerId: userId }),
        papers,
        adoptions: await adoptionsOf(
          trx,
          papers.map(({ id }) => id),
        ),
        names: await staffNames(
          trx,
          papers.map(({ approved_by }) => approved_by),
        ),
        portfolio: await trx
          .selectFrom('portfolios')
          .where('student_id', '=', userId)
          .select(['id', 'slug', 'share_token_enc'])
          .executeTakeFirst(),
        shown: await trx
          .selectFrom('portfolio_items as i')
          .innerJoin('portfolios as p', 'p.id', 'i.portfolio_id')
          .where('p.student_id', '=', userId)
          .select('i.artifact_id')
          .execute(),
      };
    });
    const keys = await database.as('system', (trx) =>
      picturesOf(
        trx,
        found.evidence.map(({ id }) => id),
      ),
    );
    const { storage } = uploads;
    const pictures = new Map(
      await Promise.all(
        [...keys].map(
          async ([id, key]) =>
            [id, storage ? await storage.downloadLink(key, '', true) : null] as const,
        ),
      ),
    );
    const shown = new Set(found.shown.map(({ artifact_id }) => artifact_id));
    const { portfolio } = found;
    return {
      path: portfolio?.share_token_enc
        ? `/portfolio/${portfolio.slug}/${box.open(portfolio.share_token_enc, portfolio.id)}`
        : null,
      courses: [...Map.groupBy(found.outcomes, ({ enrollment_id }) => enrollment_id)].flatMap(
        ([enrollmentId, outcomes]) => {
          const [first] = outcomes;
          if (!first) return [];
          const required = outcomes.filter((outcome) => outcome.required);
          return [
            {
              enrollmentId,
              code: first.course satisfies CourseCode,
              title: first.course_title,
              required: required.length,
              verified: required.filter(isVerified).length,
              isReady: isComplete(outcomes),
              sections: found.sections
                .filter(({ enrollment_id }) => enrollment_id === enrollmentId)
                .map(({ id, module, title, word_count }) => ({
                  id,
                  module,
                  title,
                  words: word_count,
                })),
              evidence: found.evidence
                .filter(({ enrollment_id }) => enrollment_id === enrollmentId)
                .map(({ id, title, outcomes: about }) => ({
                  id,
                  title,
                  outcomes: about,
                  pictureUrl: pictures.get(id) ?? null,
                  isShown: shown.has(id),
                })),
            },
          ];
        },
      ),
      papers: found.papers.map((paper) => ({
        id: paper.id,
        enrollmentId: paper.enrollment_id ?? '',
        title: paper.title,
        // The database only accepts these values.
        status: paper.status as PaperStatus,
        changeRequest: paper.change_request,
        approvedBy: found.names.get(paper.approved_by ?? '') ?? null,
        visibility: paper.visibility as PaperVisibility,
        keepAnonymisedCopy: paper.keep_anonymised_copy,
        path: paperPath(box, paper),
        sentAt: paper.created_at.toISOString(),
        publishedAt: paper.published_at?.toISOString() ?? null,
        adoptions: found.adoptions.get(paper.id) ?? [],
      })),
    };
  }

  async share(identity: Identity, address: string | undefined): Promise<string> {
    return this.#parts.database.as(identity, async (trx) => {
      const { id, slug } = await ownPortfolio(trx, identity.userId);
      const { token, hash } = newToken();
      await trx
        .updateTable('portfolios')
        .set({ share_token_hash: hash, share_token_enc: this.#parts.box.seal(token, id) })
        .where('id', '=', id)
        .execute();
      await writeAudit(trx, {
        action: 'portfolio.link_created',
        actorId: identity.userId,
        target: { type: 'portfolio', id },
        address,
      });
      return `/portfolio/${slug}/${token}`;
    });
  }

  async close(identity: Identity, address: string | undefined): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const closed = await trx
        .updateTable('portfolios')
        .set({ share_token_hash: null, share_token_enc: null })
        .where('student_id', '=', identity.userId)
        .where('share_token_hash', 'is not', null)
        .returning('id')
        .executeTakeFirst();
      if (!closed) return;
      await writeAudit(trx, {
        action: 'portfolio.link_revoked',
        actorId: identity.userId,
        target: { type: 'portfolio', id: closed.id },
        address,
      });
    });
  }

  async show(identity: Identity, artifactId: string): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const artifact = await trx
        .selectFrom('artifacts')
        .where('id', '=', artifactId)
        .where('owner_id', '=', identity.userId)
        .where('deleted_at', 'is', null)
        .select('verified_version')
        .executeTakeFirst();
      if (!artifact) throw new Problem('NOT_FOUND');
      if (artifact.verified_version === null) {
        throw new Problem('PREREQUISITE_UNMET', { detail: 'Only verified evidence can be shown' });
      }
      const { id } = await ownPortfolio(trx, identity.userId);
      const { numInsertedOrUpdatedRows } = await trx
        .insertInto('portfolio_items')
        .values({ portfolio_id: id, artifact_id: artifactId })
        .onConflict((conflict) => conflict.doNothing())
        .executeTakeFirstOrThrow();
      if (numInsertedOrUpdatedRows) {
        await addConsents(trx, identity.userId, ['show_artifact'], artifactId);
      }
    });
  }

  async hide(identity: Identity, artifactId: string): Promise<void> {
    await this.#parts.database.as(identity, (trx) =>
      trx.deleteFrom('portfolio_items').where('artifact_id', '=', artifactId).execute(),
    );
  }
}

/** There is one from the first time somebody needs it. */
async function ownPortfolio(
  trx: Transaction<DB>,
  userId: string,
): Promise<{ id: string; slug: string }> {
  await trx
    .insertInto('portfolios')
    .values({ id: newId(), student_id: userId, slug: newSlug() })
    .onConflict((conflict) => conflict.column('student_id').doNothing())
    .execute();
  return trx
    .selectFrom('portfolios')
    .where('student_id', '=', userId)
    .select(['id', 'slug'])
    .executeTakeFirstOrThrow();
}
