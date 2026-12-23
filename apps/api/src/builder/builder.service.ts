import type { DB } from '@studio/db';
import type { CourseCode, Milestone } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import { prerequisiteCodes } from '../courses/courses.service.ts';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { Problem, type FieldError } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { rubricFrom } from '../rubric.ts';
import type {
  CourseChange,
  CourseContent,
  CourseVersion,
  CourseVersions,
} from './builder.controller.ts';

type Status = CourseVersion['status'];

/** Every version, and how many students each has. People see the count, never who it is. */
const versionsOf = (trx: Transaction<DB>) =>
  trx
    .selectFrom('course_versions as v')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .leftJoin(
      sql<{ course_version_id: string; students: number }>`course_version_students()`.as('s'),
      's.course_version_id',
      'v.id',
    )
    .select([
      'v.id',
      'v.course_id',
      'v.version_no',
      'v.status',
      'v.revision',
      'v.prerequisites',
      'v.published_at',
      's.students',
      'c.code',
      'c.title',
      sql<boolean>`app_edits_course(c.id)`.as('may_edit'),
    ])
    .orderBy('v.version_no', 'desc');

async function modulesOf(
  trx: Transaction<DB>,
  versionId: string,
): Promise<CourseContent['modules']> {
  const modules = await trx
    .selectFrom('modules')
    .where('course_version_id', '=', versionId)
    .select(['id', 'title', 'word_target', 'due_at', 'real_world_lens'])
    .orderBy('position')
    .execute();
  const outcomes = await trx
    .selectFrom('outcomes as o')
    .innerJoin('modules as m', 'm.id', 'o.module_id')
    .where('m.course_version_id', '=', versionId)
    .select(['o.module_id', 'o.title', 'o.description', 'o.required', 'o.milestone', 'o.rubric'])
    .orderBy('o.code')
    .execute();
  const byModule = Map.groupBy(outcomes, ({ module_id }) => module_id);
  return modules.map((module) => ({
    id: module.id,
    title: module.title,
    wordTarget: module.word_target,
    dueAt: module.due_at?.toISOString() ?? null,
    realWorldLens: module.real_world_lens,
    outcomes: (byModule.get(module.id) ?? []).map((outcome) => ({
      title: outcome.title,
      description: outcome.description,
      required: outcome.required,
      // The database only accepts these values.
      milestone: outcome.milestone as Milestone,
      rubric: rubricFrom(outcome.rubric),
    })),
  }));
}

/** Codes follow from the order, such as 2.1 for the first outcome of the second module. */
async function writeOutcomes(
  trx: Transaction<DB>,
  modules: readonly Pick<CourseContent['modules'][number], 'id' | 'outcomes'>[],
): Promise<void> {
  const rows = modules.flatMap(({ id, outcomes }, moduleIndex) =>
    outcomes.map(({ title, description, required, milestone, rubric }, index) => ({
      id: newId(),
      module_id: id,
      code: `${moduleIndex + 1}.${index + 1}`,
      title,
      description,
      required,
      milestone,
      rubric: JSON.stringify({ rows: rubric }),
    })),
  );
  if (rows.length > 0) await trx.insertInto('outcomes').values(rows).execute();
}

/** What is still missing before students can start on it. */
function gapsIn(modules: CourseContent['modules']): FieldError[] {
  if (modules.length === 0) return [{ field: 'body.modules', message: 'Add at least one module' }];
  return modules.flatMap(({ title, outcomes }, moduleIndex) => {
    const field = `body.modules.${moduleIndex}`;
    const name = `Module ${moduleIndex + 1}`;
    return [
      ...(title ? [] : [{ field: `${field}.title`, message: `${name} needs a title` }]),
      ...(outcomes.length > 0
        ? []
        : [{ field: `${field}.outcomes`, message: `${name} needs at least one outcome` }]),
      ...outcomes.flatMap((outcome, index) => {
        const code = `${moduleIndex + 1}.${index + 1}`;
        const at = `${field}.outcomes.${index}`;
        return [
          ...(outcome.title
            ? []
            : [{ field: `${at}.title`, message: `Outcome ${code} needs a title` }]),
          ...(outcome.rubric.every(({ criterion }) => criterion)
            ? []
            : [
                {
                  field: `${at}.rubric`,
                  message: `Outcome ${code} has a rubric row without a name`,
                },
              ]),
        ];
      }),
    ];
  });
}

/** Writing courses, one draft at a time (FR-ADM-001, FR-ADM-002). */
export class BuilderService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity): Promise<CourseVersions> {
    return this.#database.as(identity, async (trx) => {
      const courses = await trx
        .selectFrom('courses as c')
        .select(['c.code', 'c.title', sql<boolean>`app_edits_course(c.id)`.as('may_edit')])
        .orderBy('c.sequence_no')
        .execute();
      const versions = await versionsOf(trx).execute();
      const counts = await trx
        .selectFrom('modules')
        .groupBy('course_version_id')
        .select((eb) => [
          'course_version_id',
          eb.cast<number>(eb.fn.countAll(), 'integer').as('modules'),
        ])
        .execute();
      const modules = new Map(counts.map((row) => [row.course_version_id, row.modules]));
      return {
        courses: courses.map(({ code, title, may_edit }) => ({
          code: code as CourseCode,
          title,
          mayEdit: may_edit,
          versions: versions
            .filter((version) => version.code === code)
            .map((version) => ({
              id: version.id,
              versionNo: version.version_no,
              status: version.status as Status,
              students: version.students ?? 0,
              modules: modules.get(version.id) ?? 0,
              publishedAt: version.published_at?.toISOString() ?? null,
            })),
        })),
      };
    });
  }

  async read(identity: Identity, id: string): Promise<CourseVersion> {
    return this.#database.as(identity, async (trx) => {
      const version = await versionsOf(trx).where('v.id', '=', id).executeTakeFirst();
      if (!version) throw new Problem('NOT_FOUND');
      const all = await versionsOf(trx).where('v.course_id', '=', version.course_id).execute();
      return {
        id,
        code: version.code as CourseCode,
        title: version.title,
        versionNo: version.version_no,
        status: version.status as Status,
        revision: version.revision,
        mayEdit: version.may_edit && version.status === 'draft',
        students: all.flatMap(({ version_no, students }) =>
          students ? [{ versionNo: version_no, count: students }] : [],
        ),
        prerequisites: prerequisiteCodes.parse(version.prerequisites),
        modules: await modulesOf(trx, id),
      };
    });
  }

  /** The draft of a course. If there is none yet, one that starts as a copy of what is published. */
  async start(identity: Identity, code: CourseCode, address: string | undefined): Promise<string> {
    return this.#database.as(identity, async (trx) => {
      const course = await trx
        .selectFrom('courses as c')
        .where('c.code', '=', code)
        .select(['c.id', sql<boolean>`app_edits_course(c.id)`.as('may_edit')])
        .executeTakeFirstOrThrow();
      if (!course.may_edit) throw new Problem('FORBIDDEN');
      const draftOf = () =>
        trx
          .selectFrom('course_versions')
          .where('course_id', '=', course.id)
          .where('status', '=', 'draft')
          .select('id')
          .executeTakeFirst();
      const existing = await draftOf();
      if (existing) return existing.id;

      const [newest] = await versionsOf(trx).where('v.course_id', '=', course.id).execute();
      const id = newId();
      const made = await trx
        .insertInto('course_versions')
        .values({
          id,
          course_id: course.id,
          version_no: (newest?.version_no ?? 0) + 1,
          status: 'draft',
          prerequisites: JSON.stringify(newest?.prerequisites ?? []),
        })
        .onConflict((conflict) => conflict.doNothing())
        .returning('id')
        .executeTakeFirst();
      // Somebody else started it at the same moment.
      if (!made) return (await draftOf())?.id ?? Promise.reject(new Problem('CONFLICT_REVISION'));

      if (newest) {
        const before = await trx
          .selectFrom('modules')
          .where('course_version_id', '=', newest.id)
          .selectAll()
          .orderBy('position')
          .execute();
        const content = await modulesOf(trx, newest.id);
        const copies = before.map((module) => ({ ...module, copyId: newId() }));
        if (copies.length > 0) {
          await trx
            .insertInto('modules')
            .values(
              copies.map((module) => ({
                id: module.copyId,
                based_on: module.id,
                course_version_id: id,
                position: module.position,
                title: module.title,
                word_target: module.word_target,
                due_at: module.due_at,
                real_world_lens: module.real_world_lens,
                section_titles: module.section_titles,
              })),
            )
            .execute();
        }
        await writeOutcomes(
          trx,
          copies.map(({ copyId }, index) => ({
            id: copyId,
            outcomes: content[index]?.outcomes ?? [],
          })),
        );
      }
      await writeAudit(trx, {
        action: 'course.draft_started',
        actorId: identity.userId,
        target: { type: 'course_version', id },
        address,
      });
      return id;
    });
  }

  async save(
    identity: Identity,
    id: string,
    { revision, prerequisites, modules }: CourseChange,
  ): Promise<number> {
    return this.#database.as(identity, async (trx) => {
      const { code } = await this.#draft(trx, id, revision);
      if (prerequisites.includes(code)) {
        throw new Problem('VALIDATION_FAILED', {
          errors: [{ field: 'body.prerequisites', message: 'A course cannot come before itself' }],
        });
      }
      const ids = modules.map((module) => module.id);
      await trx
        .deleteFrom('outcomes')
        .where('module_id', 'in', (eb) =>
          eb.selectFrom('modules').where('course_version_id', '=', id).select('id'),
        )
        .execute();
      await trx
        .deleteFrom('modules')
        .where('course_version_id', '=', id)
        .$if(ids.length > 0, (query) => query.where('id', 'not in', ids))
        .execute();
      // Out of the way first, because no two modules may have the same place, not even briefly.
      await trx
        .updateTable('modules')
        .set({ position: sql<number>`-position` })
        .where('course_version_id', '=', id)
        .execute();
      if (modules.length > 0) {
        const written = await trx
          .insertInto('modules')
          .values(
            modules.map((module, index) => ({
              id: module.id,
              course_version_id: id,
              position: index + 1,
              title: module.title,
              word_target: module.wordTarget,
              due_at: module.dueAt,
              real_world_lens: module.realWorldLens === '' ? null : module.realWorldLens,
            })),
          )
          .onConflict((conflict) =>
            conflict
              .column('id')
              .doUpdateSet((eb) => ({
                position: eb.ref('excluded.position'),
                title: eb.ref('excluded.title'),
                word_target: eb.ref('excluded.word_target'),
                due_at: eb.ref('excluded.due_at'),
                real_world_lens: eb.ref('excluded.real_world_lens'),
              }))
              .where('modules.course_version_id', '=', id),
          )
          .returning('id')
          .execute();
        // The ID of a module in another version.
        if (written.length < modules.length) throw new Problem('FORBIDDEN');
        await writeOutcomes(trx, modules);
      }
      await trx
        .updateTable('course_versions')
        .set({ prerequisites: JSON.stringify(prerequisites), revision: revision + 1 })
        .where('id', '=', id)
        .execute();
      return revision + 1;
    });
  }

  async publish(
    identity: Identity,
    id: string,
    revision: number,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { courseId, versionNo } = await this.#draft(trx, id, revision);
      const errors = gapsIn(await modulesOf(trx, id));
      if (errors.length > 0) {
        throw new Problem('VALIDATION_FAILED', { detail: 'Some parts are missing', errors });
      }
      await sql`SELECT carry_teaching_files(${id})`.execute(trx);
      await trx
        .updateTable('course_versions')
        .set({ status: 'retired' })
        .where('course_id', '=', courseId)
        .where('status', '=', 'published')
        .execute();
      await trx
        .updateTable('course_versions')
        .set({ status: 'published', published_at: sql<Date>`now()` })
        .where('id', '=', id)
        .execute();
      await writeAudit(trx, {
        action: 'course.published',
        actorId: identity.userId,
        target: { type: 'course_version', id },
        detail: { versionNo },
        address,
      });
    });
  }

  async discard(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      await this.#draft(trx, id);
      await trx
        .deleteFrom('outcomes')
        .where('module_id', 'in', (eb) =>
          eb.selectFrom('modules').where('course_version_id', '=', id).select('id'),
        )
        .execute();
      await trx.deleteFrom('modules').where('course_version_id', '=', id).execute();
      await trx.deleteFrom('course_versions').where('id', '=', id).execute();
      await writeAudit(trx, {
        action: 'course.draft_deleted',
        actorId: identity.userId,
        target: { type: 'course_version', id },
        address,
      });
    });
  }

  /** Holds the draft until the end, so that two changes come one after the other. */
  async #draft(
    trx: Transaction<DB>,
    id: string,
    revision?: number,
  ): Promise<{ courseId: string; code: CourseCode; versionNo: number }> {
    const version = await trx
      .selectFrom('course_versions as v')
      .innerJoin('courses as c', 'c.id', 'v.course_id')
      .where('v.id', '=', id)
      .select([
        'v.course_id',
        'v.version_no',
        'c.code',
        sql<boolean>`app_edits_course(c.id)`.as('may_edit'),
      ])
      .executeTakeFirst();
    if (!version) throw new Problem('NOT_FOUND');
    if (!version.may_edit) throw new Problem('FORBIDDEN');
    const held = await trx
      .selectFrom('course_versions')
      .where('id', '=', id)
      .select(['status', 'revision'])
      .forUpdate()
      .executeTakeFirst();
    if (held?.status !== 'draft') {
      throw new Problem('CONFLICT_REVISION', { detail: 'This version is published already' });
    }
    if (revision !== undefined && held.revision !== revision) {
      throw new Problem('CONFLICT_REVISION', {
        detail: 'Somebody else changed this course. Open it again to see their changes',
      });
    }
    return {
      courseId: version.course_id,
      code: version.code as CourseCode,
      versionNo: version.version_no,
    };
  }
}
