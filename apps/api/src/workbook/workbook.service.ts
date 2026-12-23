import type { DB } from '@studio/db';
import { countWords, type Maturity } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../database.ts';
import { countTime, countWords as countWritten } from '../home/writing-week.ts';
import { writeAudit } from '../audit.ts';
import { newId } from '../ids.ts';
import { notify } from '../notifications/notify.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { isReviewStaff, staffNames } from '../review/messages.ts';
import type { SecretBox } from '../secret-box.ts';
import { safeHtml, textOf } from './safe-html.ts';
import type {
  AssignedSection,
  Saved,
  SectionChange,
  Version,
  VersionText,
  WorkbookDetail,
  WorkbookSummary,
} from './workbook.controller.ts';

/** A version is kept after this many saves, or this much time, whichever comes first. */
const SAVES_PER_VERSION = 10;
const VERSION_EVERY_MS = 2 * 60_000;

interface SectionPath {
  id: string;
  sectionId: string;
}
interface VersionPath extends SectionPath {
  versionId: string;
}

const summaries = (trx: Transaction<DB>) =>
  trx
    .selectFrom('workbooks as w')
    .innerJoin('modules as m', 'm.id', 'w.module_id')
    .innerJoin('course_versions as v', 'v.id', 'm.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .innerJoin('workbook_sections as s', 's.workbook_id', 'w.id')
    .groupBy(['w.id', 'm.id', 'c.id'])
    .select((eb) => [
      'w.id',
      'w.owner_id',
      'w.active_seconds',
      'm.title',
      'm.word_target',
      'c.code',
      eb.cast<number>(eb.fn.sum('s.word_count'), 'integer').as('word_count'),
      eb.fn.max('s.updated_at').as('updated_at'),
    ]);

type SummaryRow = Awaited<ReturnType<ReturnType<typeof summaries>['execute']>>[number];

const summaryOf = (row: SummaryRow): WorkbookSummary => ({
  id: row.id,
  title: row.title,
  courseCode: row.code,
  wordTarget: row.word_target,
  wordCount: row.word_count,
  activeSeconds: row.active_seconds,
  updatedAt: row.updated_at.toISOString(),
});

/** Only the person's own: staff can read a section, but never change it. */
const ownSection = (trx: Transaction<DB>, userId: string, { id, sectionId }: SectionPath) =>
  trx
    .selectFrom('workbook_sections as s')
    .innerJoin('workbooks as w', 'w.id', 's.workbook_id')
    .where('w.owner_id', '=', userId)
    .where('w.id', '=', id)
    .where('s.id', '=', sectionId);

async function keepVersion(
  trx: Transaction<DB>,
  userId: string,
  section: { id: string; revision: number; content_md: string; word_count: number },
): Promise<void> {
  await trx
    .insertInto('workbook_versions')
    .values({
      id: newId(),
      section_id: section.id,
      revision: section.revision,
      content_md: section.content_md,
      word_count: section.word_count,
      saved_by: userId,
    })
    .onConflict((conflict) => conflict.columns(['section_id', 'revision']).doNothing())
    .execute();
  // After 30 days, the last version of each day is enough (FR-WBK-003).
  await sql`
    DELETE FROM workbook_versions old
     WHERE old.section_id = ${section.id} AND old.retained_reason IS NULL
       AND old.created_at < now() - interval '30 days'
       AND EXISTS (
         SELECT FROM workbook_versions later
          WHERE later.section_id = old.section_id AND later.revision > old.revision
            AND (later.created_at AT TIME ZONE 'Africa/Kigali')::date
              = (old.created_at AT TIME ZONE 'Africa/Kigali')::date)`.execute(trx);
}

interface WorkbookParts {
  database: Database;
  box: SecretBox;
  appOrigin: string;
}

export class WorkbookService {
  readonly #parts: WorkbookParts;
  readonly #database: Database;

  constructor(parts: WorkbookParts) {
    this.#parts = parts;
    this.#database = parts.database;
  }

  async list(identity: Identity): Promise<WorkbookSummary[]> {
    const rows = await this.#database.as(identity, (trx) =>
      summaries(trx)
        .where('w.owner_id', '=', identity.userId)
        .orderBy('updated_at', 'desc')
        .execute(),
    );
    return rows.map(summaryOf);
  }

  async open(identity: Identity, moduleId: string): Promise<string> {
    return this.#database.as(identity, async (trx) => {
      const place = await trx
        .selectFrom('modules as m')
        .innerJoin('enrollments as e', 'e.course_version_id', 'm.course_version_id')
        .where('m.id', '=', moduleId)
        .where('e.user_id', '=', identity.userId)
        .select(['e.id as enrollment_id', 'm.section_titles'])
        .executeTakeFirst();
      if (!place) throw new Problem('NOT_FOUND');

      const { enrollment_id, section_titles } = place;
      const id = newId();
      const made = await trx
        .insertInto('workbooks')
        .values({ id, enrollment_id, module_id: moduleId, owner_id: identity.userId })
        .onConflict((conflict) => conflict.columns(['enrollment_id', 'module_id']).doNothing())
        .executeTakeFirst();
      if (made.numInsertedOrUpdatedRows === 0n) {
        const existing = await trx
          .selectFrom('workbooks')
          .where('enrollment_id', '=', enrollment_id)
          .where('module_id', '=', moduleId)
          .select('id')
          .executeTakeFirstOrThrow();
        return existing.id;
      }
      await trx
        .insertInto('workbook_sections')
        .values(
          section_titles.map((title, index) => ({
            id: newId(),
            workbook_id: id,
            position: index + 1,
            title,
          })),
        )
        .execute();
      return id;
    });
  }

  async read(identity: Identity, id: string): Promise<WorkbookDetail> {
    return this.#database.as(identity, async (trx) => {
      const workbook = await summaries(trx).where('w.id', '=', id).executeTakeFirst();
      if (!workbook) throw new Problem('NOT_FOUND');
      const { full_name: student } = await trx
        .selectFrom('users')
        .where('id', '=', workbook.owner_id)
        .select('full_name')
        .executeTakeFirstOrThrow();
      const sections = await trx
        .selectFrom('workbook_sections as s')
        // Hidden from everybody who does not decide it.
        .leftJoin('section_reviewers as r', 'r.section_id', 's.id')
        .where('s.workbook_id', '=', id)
        .selectAll('s')
        .select('r.reviewer_id')
        .select(sql<boolean>`app_leads_section(s.id)`.as('may_assign'))
        .orderBy('s.position')
        .execute();
      const names = await staffNames(
        trx,
        sections.map(({ reviewer_id }) => reviewer_id),
      );
      return {
        ...summaryOf(workbook),
        mine: workbook.owner_id === identity.userId,
        mayAssign: sections.some(({ may_assign }) => may_assign),
        student,
        sections: sections.map((section) => ({
          id: section.id,
          position: section.position,
          title: section.title,
          // The database only accepts these values.
          maturity: section.maturity as Maturity,
          revision: section.revision,
          wordCount: section.word_count,
          contentMd: section.content_md,
          updatedAt: section.updated_at.toISOString(),
          reviewer:
            section.may_assign && section.reviewer_id
              ? {
                  id: section.reviewer_id,
                  fullName: names.get(section.reviewer_id) ?? 'Former staff',
                }
              : null,
        })),
      };
    });
  }

  async assigned(identity: Identity): Promise<AssignedSection[]> {
    const rows = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('section_reviewers as r')
        .innerJoin('workbook_sections as s', 's.id', 'r.section_id')
        .innerJoin('workbooks as w', 'w.id', 's.workbook_id')
        .innerJoin('users as u', 'u.id', 'w.owner_id')
        .innerJoin('modules as m', 'm.id', 'w.module_id')
        .innerJoin('course_versions as v', 'v.id', 'm.course_version_id')
        .innerJoin('courses as c', 'c.id', 'v.course_id')
        .where('r.reviewer_id', '=', identity.userId)
        .orderBy('r.created_at', 'desc')
        .select(['s.id', 's.workbook_id', 's.title', 's.word_count', 'r.created_at'])
        .select(['u.full_name', 'm.title as module_title', 'c.code'])
        .execute(),
    );
    return rows.map((row) => ({
      id: row.id,
      workbookId: row.workbook_id,
      title: row.title,
      moduleTitle: row.module_title,
      courseCode: row.code,
      student: row.full_name,
      wordCount: row.word_count,
      assignedAt: row.created_at.toISOString(),
    }));
  }

  /** The course lead of the cohort, or an administrator, decides this (FR-WBK-009). */
  async assign(
    identity: Identity,
    { id, sectionId }: SectionPath,
    reviewerId: string | null,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const section = await trx
        .selectFrom('workbook_sections as s')
        .innerJoin('workbooks as w', 'w.id', 's.workbook_id')
        .innerJoin('modules as m', 'm.id', 'w.module_id')
        .leftJoin('section_reviewers as r', 'r.section_id', 's.id')
        .where('w.id', '=', id)
        .where('s.id', '=', sectionId)
        .select(['s.title', 'w.owner_id', 'm.title as module_title', 'r.reviewer_id'])
        .select(sql<boolean>`app_leads_section(s.id)`.as('may_assign'))
        .executeTakeFirst();
      if (!section) throw new Problem('NOT_FOUND');
      if (!section.may_assign) throw new Problem('FORBIDDEN');
      if (section.reviewer_id === reviewerId) return;
      if (
        reviewerId !== null &&
        (reviewerId === section.owner_id || !(await isReviewStaff(trx, reviewerId)))
      ) {
        throw new Problem('NOT_FOUND');
      }
      await trx.deleteFrom('section_reviewers').where('section_id', '=', sectionId).execute();
      if (reviewerId !== null) {
        await trx
          .insertInto('section_reviewers')
          .values({
            section_id: sectionId,
            reviewer_id: reviewerId,
            assigned_by: identity.userId,
          })
          .execute();
      }
      await writeAudit(trx, {
        action: 'workbook.section_assigned',
        actorId: identity.userId,
        target: { type: 'workbook_section', id: sectionId },
        detail: { from: section.reviewer_id, to: reviewerId },
        address,
      });
      if (reviewerId !== null && reviewerId !== identity.userId) {
        await notify(trx, this.#parts, {
          userId: reviewerId,
          kind: 'review_assigned',
          title: `${section.module_title}: ${section.title}`,
          about: { sectionId, workbookId: id, isForStaff: true },
        });
      }
    });
  }

  async save(identity: Identity, path: SectionPath, change: SectionChange): Promise<Saved> {
    return this.#database.as(identity, (trx) => this.#save(trx, identity.userId, path, change));
  }

  async #save(
    trx: Transaction<DB>,
    userId: string,
    path: SectionPath,
    { revision, contentMd, maturity, keepBoth = false }: SectionChange,
  ): Promise<Saved> {
    const before = await ownSection(trx, userId, path)
      .select(['s.id', 's.revision', 's.content_md', 's.word_count'])
      // Two saves at once take turns, so the second one sees the first.
      .forUpdate('s')
      .executeTakeFirst();
    if (!before) throw new Problem('NOT_FOUND');
    if (before.revision !== revision) throw new Problem('CONFLICT_REVISION');

    const html = contentMd === undefined ? undefined : safeHtml(contentMd);
    const after = await trx
      .updateTable('workbook_sections')
      .set({
        revision: revision + 1,
        ...(maturity !== undefined && { maturity }),
        ...(html !== undefined && {
          content_md: contentMd,
          content_html_clean: html,
          word_count: countWords(textOf(html)),
        }),
      })
      .where('id', '=', path.sectionId)
      .returning(['id', 'revision', 'content_md', 'word_count', 'maturity', 'updated_at'])
      .executeTakeFirstOrThrow();

    if (after.content_md !== before.content_md) {
      await countWritten(trx, userId, after.word_count - before.word_count);
      if (keepBoth) await keepVersion(trx, userId, before);
      const last = await trx
        .selectFrom('workbook_versions')
        .where('section_id', '=', path.sectionId)
        .select(['revision', 'created_at'])
        .orderBy('revision', 'desc')
        .limit(1)
        .executeTakeFirst();
      const isDue =
        !last ||
        after.revision - last.revision >= SAVES_PER_VERSION ||
        after.updated_at.getTime() - last.created_at.getTime() >= VERSION_EVERY_MS;
      if (keepBoth || isDue) await keepVersion(trx, userId, after);
    }
    return {
      revision: after.revision,
      wordCount: after.word_count,
      maturity: after.maturity as Maturity,
      updatedAt: after.updated_at.toISOString(),
    };
  }

  async versions(identity: Identity, path: SectionPath): Promise<Version[]> {
    const rows = await this.#database.as(identity, (trx) =>
      ownSection(trx, identity.userId, path)
        .innerJoin('workbook_versions as v', 'v.section_id', 's.id')
        .select(['v.id', 'v.revision', 'v.word_count', 'v.created_at'])
        .orderBy('v.revision', 'desc')
        .execute(),
    );
    return rows.map((row) => ({
      id: row.id,
      revision: row.revision,
      wordCount: row.word_count,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async version(identity: Identity, path: VersionPath): Promise<VersionText> {
    const row = await this.#database.as(identity, (trx) =>
      this.#version(trx, identity.userId, path),
    );
    return {
      id: row.id,
      revision: row.revision,
      wordCount: row.word_count,
      createdAt: row.created_at.toISOString(),
      contentMd: row.content_md,
    };
  }

  async restore(identity: Identity, path: VersionPath, revision: number): Promise<Saved> {
    return this.#database.as(identity, async (trx) => {
      const { content_md: contentMd } = await this.#version(trx, identity.userId, path);
      return this.#save(trx, identity.userId, path, { revision, contentMd, keepBoth: true });
    });
  }

  async #version(trx: Transaction<DB>, userId: string, path: VersionPath) {
    const row = await ownSection(trx, userId, path)
      .innerJoin('workbook_versions as v', 'v.section_id', 's.id')
      .where('v.id', '=', path.versionId)
      .select(['v.id', 'v.revision', 'v.word_count', 'v.created_at', 'v.content_md'])
      .executeTakeFirst();
    if (!row) throw new Problem('NOT_FOUND');
    return row;
  }

  /** Time between two signs of typing counts, unless they are over 5 minutes apart (FR-WBK-005). */
  async heartbeat(identity: Identity, id: string): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const result = await trx
        .updateTable('workbooks')
        .set({
          active_seconds: sql<number>`active_seconds + CASE
            WHEN last_active_at >= now() - interval '5 minutes'
            THEN round(extract(epoch FROM now() - last_active_at))::int ELSE 0 END`,
          last_active_at: sql<Date>`now()`,
        })
        .where('id', '=', id)
        .where('owner_id', '=', identity.userId)
        .executeTakeFirst();
      if (result.numUpdatedRows === 0n) throw new Problem('NOT_FOUND');
      await countTime(trx, identity.userId);
    });
  }
}
