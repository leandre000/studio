import type { DB } from '@studio/db';
import type { CommentKind, CommentState, CourseCode } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { notify } from '../notifications/notify.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { staffNames } from '../review/messages.ts';
import type { SecretBox } from '../secret-box.ts';
import type {
  NewWorkbookComment,
  StudentWorkbooks,
  WorkbookComments,
} from './comments.controller.ts';

type Thread = WorkbookComments['threads'][number];

/** A section with whose it is, if this person may read it. */
const sectionOf = (trx: Transaction<DB>, sectionId: string) =>
  trx
    .selectFrom('workbook_sections as s')
    .innerJoin('workbooks as w', 'w.id', 's.workbook_id')
    .innerJoin('modules as m', 'm.id', 'w.module_id')
    .where('s.id', '=', sectionId)
    .select(['s.id', 's.title', 's.workbook_id', 'w.owner_id', 'm.title as module_title'])
    .select(sql<'writer' | 'staff' | null>`app_part_in_section(s.id)`.as('part'))
    .executeTakeFirst();

/** The comment that others answer. An answer is not one. */
async function threadOf(trx: Transaction<DB>, id: string) {
  const thread = await trx
    .selectFrom('comments')
    .where('id', '=', id)
    .where('parent_id', 'is', null)
    .select(['id', 'section_id'])
    .executeTakeFirst();
  if (!thread?.section_id) throw new Problem('NOT_FOUND');
  const section = await sectionOf(trx, thread.section_id);
  if (!section?.part) throw new Problem('NOT_FOUND');
  return { id: thread.id, section, part: section.part };
}

export class CommentsService {
  readonly #parts: { database: Database; box: SecretBox; appOrigin: string };

  constructor(parts: { database: Database; box: SecretBox; appOrigin: string }) {
    this.#parts = parts;
  }

  async students(identity: Identity): Promise<StudentWorkbooks> {
    const rows = await this.#parts.database.as(identity, (trx) =>
      trx
        .selectFrom('enrollments as e')
        .innerJoin('users as u', 'u.id', 'e.user_id')
        .innerJoin('cohorts as h', 'h.id', 'e.cohort_id')
        .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
        .innerJoin('courses as c', 'c.id', 'v.course_id')
        .leftJoin('workbooks as w', 'w.enrollment_id', 'e.id')
        .leftJoin('modules as m', 'm.id', 'w.module_id')
        .where('h.is_sandbox', '=', false)
        // Somebody with one review from another cohort sees that review, not the student (J25).
        .where((eb) =>
          eb.or([
            eb.val(identity.roles.includes('admin')),
            eb.exists(
              eb
                .selectFrom('staff_cohorts as sc')
                .whereRef('sc.cohort_id', '=', 'e.cohort_id')
                .where('sc.staff_id', '=', identity.userId),
            ),
          ]),
        )
        .orderBy('u.full_name')
        .orderBy('e.id')
        .orderBy('m.position')
        .select(['e.id as enrollment_id', 'u.full_name', 'c.code', 'c.title as course_title'])
        .select(['w.id', 'm.title', 'm.word_target'])
        .select((eb) => [
          eb
            .selectFrom('workbook_sections as s')
            .whereRef('s.workbook_id', '=', 'w.id')
            .select(sql<number>`sum(s.word_count)::int`.as('words'))
            .as('word_count'),
          eb
            .selectFrom('workbook_sections as s')
            .whereRef('s.workbook_id', '=', 'w.id')
            .select((inner) => inner.fn.max('s.updated_at').as('last'))
            .as('updated_at'),
          eb
            .selectFrom('comments as t')
            .innerJoin('workbook_sections as s', 's.id', 't.section_id')
            .whereRef('s.workbook_id', '=', 'w.id')
            .where('t.parent_id', 'is', null)
            .where('t.state', '=', 'addressed')
            .select(sql<number>`count(*)::int`.as('waiting'))
            .as('to_check'),
        ])
        .execute(),
    );
    const students = new Map<string, StudentWorkbooks['students'][number]>();
    for (const row of rows) {
      const student = students.get(row.enrollment_id) ?? {
        enrollmentId: row.enrollment_id,
        fullName: row.full_name,
        // The database only accepts these values.
        courseCode: row.code as CourseCode,
        courseTitle: row.course_title,
        workbooks: [],
      };
      students.set(row.enrollment_id, student);
      if (row.id === null || row.title === null || row.updated_at === null) continue;
      student.workbooks.push({
        id: row.id,
        title: row.title,
        wordCount: row.word_count ?? 0,
        wordTarget: row.word_target,
        updatedAt: row.updated_at.toISOString(),
        toCheck: row.to_check ?? 0,
      });
    }
    return { students: [...students.values()] };
  }

  async list(identity: Identity, workbookId: string): Promise<WorkbookComments> {
    return this.#parts.database.as(identity, async (trx) => {
      const workbook = await trx
        .selectFrom('workbooks as w')
        .innerJoin('workbook_sections as s', 's.workbook_id', 'w.id')
        .where('w.id', '=', workbookId)
        .select('w.owner_id')
        .select(sql<string | null>`app_part_in_section(s.id)`.as('part'))
        .executeTakeFirst();
      if (!workbook) throw new Problem('NOT_FOUND');
      const rows = await trx
        .selectFrom('comments as c')
        .innerJoin('workbook_sections as s', 's.id', 'c.section_id')
        .where('s.workbook_id', '=', workbookId)
        .orderBy('c.created_at')
        .orderBy('c.id')
        .selectAll('c')
        .select('s.id as section_id')
        .execute();
      const names = await staffNames(
        trx,
        rows.map(({ author_id }) => author_id),
      );
      const threads = new Map<string, Thread>();
      for (const row of rows) {
        const thread = threads.get(row.parent_id ?? row.id) ?? {
          id: row.id,
          sectionId: row.section_id,
          quote: row.quote,
          quoteBefore: row.quote_before,
          state: row.state as CommentState,
          messages: [],
        };
        threads.set(thread.id, thread);
        thread.messages.push({
          id: row.id,
          mine: row.author_id === identity.userId,
          byStudent: row.author_id === workbook.owner_id,
          author: names.get(row.author_id) ?? null,
          kind: row.kind as CommentKind,
          state: row.state as CommentState,
          body: row.body,
          createdAt: row.created_at.toISOString(),
        });
      }
      return { mayComment: workbook.part === 'staff', threads: [...threads.values()] };
    });
  }

  async add(
    identity: Identity,
    workbookId: string,
    { sectionId, quote, quoteBefore, body }: NewWorkbookComment,
  ): Promise<string> {
    return this.#parts.database.as(identity, async (trx) => {
      const section = await sectionOf(trx, sectionId);
      if (section?.workbook_id !== workbookId || section.part !== 'staff') {
        throw new Problem('NOT_FOUND');
      }
      const id = newId();
      await trx
        .insertInto('comments')
        .values({
          id,
          section_id: sectionId,
          author_id: identity.userId,
          quote,
          quote_before: quoteBefore,
          body,
        })
        .execute();
      await this.#tell(trx, section, section.owner_id);
      return id;
    });
  }

  async reply(identity: Identity, id: string, body: string): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const { section, part } = await threadOf(trx, id);
      await trx
        .insertInto('comments')
        .values({
          id: newId(),
          section_id: section.id,
          parent_id: id,
          author_id: identity.userId,
          body,
        })
        .execute();
      if (part === 'staff') {
        await this.#tell(trx, section, section.owner_id);
        return;
      }
      // The last member of staff who wrote here. Somebody always did, as staff begin.
      const last = await trx
        .selectFrom('comments')
        .where((eb) => eb.or([eb('id', '=', id), eb('parent_id', '=', id)]))
        .where('author_id', '<>', identity.userId)
        .orderBy('created_at', 'desc')
        .select('author_id')
        .executeTakeFirstOrThrow();
      await this.#tell(trx, section, last.author_id);
    });
  }

  async setState(identity: Identity, id: string, state: CommentState): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const { part } = await threadOf(trx, id);
      if ((part === 'writer') !== (state === 'addressed')) throw new Problem('FORBIDDEN');
      // Already settled by staff, or said before: then there is nothing to change.
      await trx.updateTable('comments').set({ state }).where('id', '=', id).execute();
    });
  }

  async #tell(
    trx: Transaction<DB>,
    section: NonNullable<Awaited<ReturnType<typeof sectionOf>>>,
    userId: string,
  ): Promise<void> {
    await notify(trx, this.#parts, {
      userId,
      kind: 'new_feedback',
      title: `${section.module_title}: ${section.title}`,
      about: {
        sectionId: section.id,
        workbookId: section.workbook_id,
        isForStaff: userId !== section.owner_id,
      },
    });
  }
}
