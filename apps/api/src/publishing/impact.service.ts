import type { DB } from '@studio/db';
import { FORMER_TRAINEE } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { isComplete, isVerified, outcomesOn } from '../home/outcomes.ts';
import { namesOf } from './paper.ts';
import { contentOf, paperPath, type PublishingParts } from './papers.service.ts';
import { publicPapers } from './public.service.ts';
import type { Impact } from './reports.controller.ts';

/** Everybody who learns in a real cohort. Practice cohorts never count. */
const enrolled = (trx: Transaction<DB>) =>
  trx
    .selectFrom('enrollments as e')
    .innerJoin('cohorts as h', 'h.id', 'e.cohort_id')
    .where('h.is_sandbox', '=', false)
    .select(['e.id', 'e.user_id', 'e.cohort_id', 'h.name'])
    .select(sql<string>`h.starts_on::text`.as('starts_on'))
    .orderBy('h.starts_on')
    .orderBy('h.name');

/**
 * What funders see (FR-PUB-008). It reads as `system` and gives back totals and published work
 * only: row-level security shows a funder no student and no draft at all.
 */
export class ImpactService {
  readonly #parts: PublishingParts;

  constructor(parts: PublishingParts) {
    this.#parts = parts;
  }

  async read(): Promise<Impact> {
    const { database, box } = this.#parts;
    return database.as('system', async (trx) => {
      const people = await enrolled(trx).execute();
      const outcomes = await outcomesOn(
        trx,
        sql`(SELECT unnest(${people.map(({ id }) => id)}::uuid[]))`,
      ).execute();
      const done = new Set(
        [...Map.groupBy(outcomes, ({ enrollment_id }) => enrollment_id)]
          .filter(([, all]) => isComplete(all))
          .map(([id]) => id),
      );
      const countOf = (some: typeof people) => new Set(some.map(({ user_id }) => user_id)).size;
      const finishedIn = (some: typeof people) => countOf(some.filter(({ id }) => done.has(id)));
      const papers = await publicPapers(trx).select('visibility').execute();
      const shown = papers.filter(({ visibility }) => visibility === 'portfolio');
      const { used } = await trx
        .selectFrom('adoptions')
        .select(sql<number>`count(DISTINCT publication_id)::int`.as('used'))
        .executeTakeFirstOrThrow();
      const names = await namesOf(
        trx,
        shown.map(({ author_id }) => author_id),
      );
      const portfolios = await trx
        .selectFrom('portfolios as p')
        .innerJoin('users as u', 'u.id', 'p.student_id')
        .where('p.share_token_enc', 'is not', null)
        .orderBy('u.full_name')
        .select(['p.id', 'p.slug', 'p.share_token_enc', 'u.full_name'])
        .execute();
      return {
        since: people[0]?.starts_on ?? null,
        trainees: countOf(people),
        finished: finishedIn(people),
        outcomesVerified: outcomes.filter(isVerified).length,
        papersPublished: papers.length,
        papersUsed: used,
        cohorts: [...Map.groupBy(people, ({ cohort_id }) => cohort_id).values()].map((some) => ({
          name: some[0]?.name ?? '',
          trainees: countOf(some),
          finished: finishedIn(some),
        })),
        papers: shown.map((paper) => ({
          title: paper.title,
          author: paper.anonymised_at
            ? FORMER_TRAINEE
            : (names.get(paper.author_id) ?? FORMER_TRAINEE),
          course: contentOf(paper).course,
          publishedAt: (paper.published_at ?? new Date()).toISOString(),
          path: paperPath(box, paper) ?? '',
        })),
        portfolios: portfolios.flatMap(({ id, slug, share_token_enc, full_name }) =>
          share_token_enc
            ? [{ name: full_name, path: `/portfolio/${slug}/${box.open(share_token_enc, id)}` }]
            : [],
        ),
      };
    });
  }
}
