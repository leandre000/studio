import type { DB } from '@studio/db';
import type { Transaction } from 'kysely';
import { hashToken } from '../identity/tokens.ts';
import { Problem } from '../problem.ts';
import { stamped, verifiedEvidence, type PaperView } from './paper.ts';
import { contentOf, paperPath, pdfLink, viewOf, type PublishingParts } from './papers.service.ts';
import type { PortfolioPage } from './public.controller.ts';

/** It reads as `system`, so this and `viewOf` are all that decides what strangers see. */
export class PublicService {
  readonly #parts: PublishingParts;

  constructor(parts: PublishingParts) {
    this.#parts = parts;
  }

  async paper(token: string): Promise<PaperView> {
    const { database, uploads } = this.#parts;
    return database.as('system', async (trx) => {
      const paper = await publishedPaper(trx, token);
      return viewOf(trx, uploads, { ...paper, content: contentOf(paper) });
    });
  }

  async pdf(token: string): Promise<string> {
    const { database, uploads } = this.#parts;
    return pdfLink(uploads, await database.as('system', (trx) => publishedPaper(trx, token)));
  }

  async portfolio(slug: string, token: string): Promise<PortfolioPage> {
    const { database, box, uploads } = this.#parts;
    return database.as('system', async (trx) => {
      const portfolio = await trx
        .selectFrom('portfolios as p')
        .innerJoin('users as u', 'u.id', 'p.student_id')
        .where('p.slug', '=', slug)
        .where('p.share_token_hash', '=', hashToken(token))
        .select(['p.id', 'p.student_id', 'u.full_name'])
        .executeTakeFirst();
      if (!portfolio) throw new Problem('NOT_FOUND');
      const papers = await publicPapers(trx)
        .where('author_id', '=', portfolio.student_id)
        .where('visibility', '=', 'portfolio')
        .execute();
      const items = await trx
        .selectFrom('portfolio_items')
        .where('portfolio_id', '=', portfolio.id)
        .select('artifact_id')
        .execute();
      const evidence = await verifiedEvidence(trx, {
        ownerId: portfolio.student_id,
        ids: items.map(({ artifact_id }) => artifact_id),
      });
      return {
        name: portfolio.full_name,
        papers: papers.map((paper) => ({
          title: paper.title,
          course: contentOf(paper).course,
          publishedAt: (paper.published_at ?? new Date()).toISOString(),
          path: paperPath(box, paper) ?? '',
        })),
        evidence: await stamped(
          trx,
          uploads,
          evidence.map((one) => ({
            artifactId: one.id,
            title: one.title,
            outcomes: one.outcomes,
            verifiedBy: one.decided_by,
            verifiedAt: one.decided_at?.toISOString() ?? null,
          })),
        ),
      };
    });
  }
}

/** Every paper that is public now, the newest first. */
export const publicPapers = (trx: Transaction<DB>) =>
  trx
    .selectFrom('publications')
    .where('status', '=', 'published')
    .orderBy('published_at', 'desc')
    .orderBy('id')
    .select(['id', 'title', 'content', 'author_id', 'anonymised_at', 'published_at'])
    .select(['pdf_key', 'share_token_enc']);

async function publishedPaper(trx: Transaction<DB>, token: string) {
  const paper = await publicPapers(trx)
    .where('share_token_hash', '=', hashToken(token))
    .executeTakeFirst();
  if (!paper) throw new Problem('NOT_FOUND');
  return paper;
}
