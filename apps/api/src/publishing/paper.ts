import type { DB } from '@studio/db';
import {
  PICTURE_TYPES,
  referenceOf,
  referencesIn,
  type FileType,
  type Source,
} from '@studio/shared';
import type { Element, Root } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';
import { sql, type Transaction } from 'kysely';
import { isComplete, outcomesOn } from '../home/outcomes.ts';
import { smallKey } from '../evidence/checker.ts';
import type { Uploads } from '../evidence/uploads.ts';
import { Problem } from '../problem.ts';

/** A paper as it is kept: the work on the day it was sent in, and never changed after that. */
export interface PaperContent {
  course: { code: string; title: string };
  parts: { title: string; sections: { title: string; html: string }[] }[];
  references: ReturnType<typeof referenceOf>[];
  evidence: {
    artifactId: string;
    title: string;
    outcomes: { code: string; title: string }[];
    /** The ID of a member of staff. Their name is looked up each time. */
    verifiedBy: string | null;
    verifiedAt: string | null;
  }[];
}

/** What people may read of a paper, and all of it (FR-PUB-005). */
export interface PaperView {
  title: string;
  author: string;
  course: { code: string; title: string };
  publishedAt: string | null;
  parts: PaperContent['parts'];
  references: PaperContent['references'];
  evidence: StampedEvidence[];
}
export interface StampedEvidence {
  title: string;
  outcomes: { code: string; title: string }[];
  verifiedBy: string | null;
  verifiedAt: string | null;
  /** A small copy, without the place where it was taken. The link works for five minutes. */
  pictureUrl: string | null;
}

export interface PaperChoice {
  enrollmentId: string;
  title: string;
  sections: string[];
  evidence: string[];
}

/** Verified evidence of these enrollments, with its stamp (FR-PUB-006). */
export async function verifiedEvidence(
  trx: Transaction<DB>,
  only: { enrollmentId?: string; ids?: string[]; ownerId?: string },
) {
  return trx
    .selectFrom('artifacts as a')
    .innerJoin('enrollments as e', 'e.id', 'a.enrollment_id')
    .where('a.deleted_at', 'is', null)
    .where('a.verified_version', 'is not', null)
    .$if(only.enrollmentId !== undefined, (query) =>
      query.where('a.enrollment_id', '=', only.enrollmentId ?? ''),
    )
    .$if(only.ownerId !== undefined, (query) => query.where('a.owner_id', '=', only.ownerId ?? ''))
    .$if(only.ids !== undefined, (query) =>
      query.where(sql<boolean>`a.id = ANY (${only.ids ?? []}::uuid[])`),
    )
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom('review_items as i')
          .whereRef('i.artifact_id', '=', 'a.id')
          .whereRef('i.version_no', '=', 'a.verified_version')
          .where('i.decision', '=', 'verified')
          .orderBy('i.decided_at', 'desc')
          .limit(1)
          .select(['i.decided_by', 'i.decided_at'])
          .as('i'),
      (join) => join.onTrue(),
    )
    .select([
      'a.id',
      'a.enrollment_id',
      'a.title',
      'i.decided_by',
      'i.decided_at',
      sql<{ code: string; title: string }[]>`(
        SELECT coalesce(jsonb_agg(jsonb_build_object('code', o.code, 'title', o.title)
                                  ORDER BY o.code), '[]')
          FROM evidence_links l JOIN outcomes o ON o.id = l.outcome_id
         WHERE l.artifact_id = a.id)`.as('outcomes'),
    ])
    .orderBy('i.decided_at')
    .orderBy('a.id')
    .execute();
}

/** Every section with words in it, in the order of the course. */
export const writtenSections = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('workbook_sections as s')
    .innerJoin('workbooks as w', 'w.id', 's.workbook_id')
    .innerJoin('modules as m', 'm.id', 'w.module_id')
    .where('w.owner_id', '=', userId)
    .where('s.word_count', '>', 0)
    .orderBy('m.position')
    .orderBy('s.position')
    .select(['s.id', 's.title', 's.word_count', 'w.enrollment_id', 'm.title as module']);

/** Changes the marks for sources and evidence into links inside the paper. */
function linkUp(html: string, cited: Source[], evidence: { id: string; title: string }[]): string {
  const tree = fromHtml(html, { fragment: true });
  // The paper has a title, parts and sections above the headings that a student makes. Those may
  // skip levels, which screen readers cannot follow.
  const used = [1, 2, 3, 4, 5, 6].filter((level) => html.includes(`<h${level}`));
  let above = 3;
  const visit = (node: Root | Element) => {
    node.children = node.children.flatMap((child): Element['children'] => {
      if (child.type !== 'element') return child.type === 'text' ? [child] : [];
      visit(child);
      const heading = /^h([1-6])$/.exec(child.tagName);
      if (heading) {
        above = Math.min(6, above + 1, 4 + used.indexOf(Number(heading[1])));
        child.tagName = `h${above}`;
      }
      if (child.tagName !== 'a') return [child];
      const [kind, id] = String(child.properties['href']).split(':', 2);
      if (kind === 'cite') {
        const at = cited.findIndex((source) => source.id === id);
        // A source that was removed leaves the words that cited it.
        if (at < 0) return child.children;
        child.properties = { href: `#source-${at + 1}` };
      }
      if (kind === 'evidence') {
        const at = evidence.findIndex((one) => one.id === id);
        const found = evidence[at];
        if (!found) return [];
        child.properties = { href: `#evidence-${at + 1}` };
        child.children = [{ type: 'text', value: `Evidence ${at + 1}: ${found.title}` }];
      }
      return [child];
    });
  };
  visit(tree);
  return toHtml(tree);
}

/** Puts a paper together from what the student chose. Only verified work can be in it. */
export async function compile(
  trx: Transaction<DB>,
  userId: string,
  choice: PaperChoice,
): Promise<PaperContent> {
  const outcomes = await outcomesOn(
    trx,
    sql`(SELECT id FROM enrollments WHERE id = ${choice.enrollmentId} AND user_id = ${userId})`,
  ).execute();
  const [first] = outcomes;
  if (!first) throw new Problem('NOT_FOUND');
  if (!isComplete(outcomes)) {
    throw new Problem('PREREQUISITE_UNMET', {
      detail: 'Every required outcome of this course has to be verified first',
    });
  }
  const sections = await writtenSections(trx, userId)
    .where('w.enrollment_id', '=', choice.enrollmentId)
    .where(sql<boolean>`s.id = ANY (${choice.sections}::uuid[])`)
    .select(['s.content_md', 's.content_html_clean'])
    .execute();
  const evidence = await verifiedEvidence(trx, {
    enrollmentId: choice.enrollmentId,
    ownerId: userId,
    ids: choice.evidence,
  });
  if (
    sections.length !== new Set(choice.sections).size ||
    evidence.length !== new Set(choice.evidence).size
  ) {
    throw new Problem('CONFLICT_REVISION', {
      detail: 'Something you chose has changed since. Look at the list again',
    });
  }
  const rows = await trx.selectFrom('sources').where('owner_id', '=', userId).selectAll().execute();
  const cited = referencesIn(
    sections.map(({ content_md }) => content_md),
    rows.map(({ published_in, ...source }) => ({ ...source, publishedIn: published_in })),
  );
  return {
    course: { code: first.course, title: first.course_title },
    parts: [...Map.groupBy(sections, ({ module }) => module)].map(([title, all]) => ({
      title,
      sections: all.map((section) => ({
        title: section.title,
        html: linkUp(section.content_html_clean, cited, evidence),
      })),
    })),
    references: cited.map(referenceOf),
    evidence: evidence.map((one) => ({
      artifactId: one.id,
      title: one.title,
      outcomes: one.outcomes,
      verifiedBy: one.decided_by,
      verifiedAt: one.decided_at?.toISOString() ?? null,
    })),
  };
}

/** Names of staff. As `system`, because nobody may be signed in. */
export async function namesOf(
  trx: Transaction<DB>,
  ids: (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await trx
    .selectFrom('users')
    .where('id', 'in', wanted)
    .select(['id', 'full_name'])
    .execute();
  return new Map(rows.map(({ id, full_name }) => [id, full_name]));
}

/** The files of the verified versions that are pictures, by artifact. As `system`. */
export async function picturesOf(
  trx: Transaction<DB>,
  artifactIds: string[],
): Promise<Map<string, string>> {
  const rows = await trx
    .selectFrom('artifacts as a')
    .innerJoin('artifact_versions as v', (join) =>
      join.onRef('v.artifact_id', '=', 'a.id').onRef('v.version_no', '=', 'a.verified_version'),
    )
    .where(sql<boolean>`a.id = ANY (${artifactIds}::uuid[])`)
    .where('a.deleted_at', 'is', null)
    .where('v.state', '=', 'ready')
    .where('v.file_type', 'in', [...PICTURE_TYPES] satisfies FileType[])
    .select(['a.id', 'v.storage_key'])
    .execute();
  return new Map(rows.map(({ id, storage_key }) => [id, smallKey(storage_key)]));
}

/** Adds who verified it, and the picture, to evidence that may be shown. As `system`. */
export async function stamped(
  trx: Transaction<DB>,
  { storage }: Uploads,
  evidence: PaperContent['evidence'],
): Promise<StampedEvidence[]> {
  const pictures = await picturesOf(
    trx,
    evidence.map(({ artifactId }) => artifactId),
  );
  const names = await namesOf(
    trx,
    evidence.map(({ verifiedBy }) => verifiedBy),
  );
  return Promise.all(
    evidence.map(async ({ artifactId, title, outcomes, verifiedBy, verifiedAt }) => {
      const key = pictures.get(artifactId);
      return {
        title,
        outcomes,
        verifiedBy: names.get(verifiedBy ?? '') ?? null,
        verifiedAt,
        pictureUrl: key && storage ? await storage.downloadLink(key, '', true) : null,
      };
    }),
  );
}
