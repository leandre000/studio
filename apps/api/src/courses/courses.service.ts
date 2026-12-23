import type { DB } from '@studio/db';
import { COURSE_CODES, type Milestone } from '@studio/shared';
import type { Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../database.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { rubricFrom } from '../rubric.ts';
import type { CourseDetail, Pathway } from './courses.controller.ts';

/** `course_versions.prerequisites`: the codes of the courses that come first. */
export const prerequisiteCodes = z.array(z.enum(COURSE_CODES));

/**
 * Every course, with the version this person should see: the one they joined, which stays
 * theirs when a newer one comes out, or else the newest published one.
 */
const coursesFor = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('courses as c')
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom('course_versions as v')
          // Staff can read other people's enrolments, so the person has to be named here.
          .leftJoin('enrollments as e', (join) =>
            join.onRef('e.course_version_id', '=', 'v.id').on('e.user_id', '=', userId),
          )
          .whereRef('v.course_id', '=', 'c.id')
          .where((or) => or.or([or('v.status', '=', 'published'), or('e.id', 'is not', null)]))
          .select(['v.id', 'v.prerequisites', 'e.id as enrollment_id'])
          .orderBy('e.created_at', (order) => order.desc().nullsLast())
          .orderBy('v.version_no', 'desc')
          .limit(1)
          .as('version'),
      (join) => join.onTrue(),
    )
    .select((eb) => [
      'c.code',
      'c.title',
      'c.sequence_no',
      'version.id as version_id',
      'version.prerequisites',
      'version.enrollment_id',
      eb
        .selectFrom('outcomes as o')
        .innerJoin('modules as m', 'm.id', 'o.module_id')
        .whereRef('m.course_version_id', '=', 'version.id')
        .select((count) => count.cast<number>(count.fn.countAll(), 'integer').as('n'))
        .as('outcome_count'),
    ])
    .orderBy('c.sequence_no');

type CourseRow = Awaited<ReturnType<ReturnType<typeof coursesFor>['execute']>>[number];

const summaryOf = (row: CourseRow): Pathway['courses'][number] => ({
  code: z.enum(COURSE_CODES).parse(row.code),
  title: row.title,
  position: row.sequence_no,
  enrolled: row.enrollment_id !== null,
  outcomeCount: row.outcome_count ?? 0,
});

export class CoursesService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity): Promise<Pathway['courses']> {
    const rows = await this.#database.as(identity, (trx) =>
      coursesFor(trx, identity.userId).execute(),
    );
    return rows.map(summaryOf);
  }

  async read(identity: Identity, code: string): Promise<CourseDetail> {
    return this.#database.as(identity, async (trx) => {
      const courses = await coursesFor(trx, identity.userId).execute();
      const course = courses.find((row) => row.code === code);
      if (!course) throw new Problem('NOT_FOUND');

      const first = prerequisiteCodes.parse(course.prerequisites ?? []);
      const modules = await trx
        .selectFrom('modules')
        .where('course_version_id', '=', course.version_id)
        .selectAll()
        .orderBy('position')
        .execute();
      const outcomes = await trx
        .selectFrom('outcomes as o')
        .innerJoin('modules as m', 'm.id', 'o.module_id')
        .where('m.course_version_id', '=', course.version_id)
        .select(['o.id', 'o.module_id', 'o.code', 'o.title', 'o.description', 'o.required'])
        .select(['o.milestone', 'o.rubric'])
        .orderBy('o.code')
        .execute();
      const byModule = Map.groupBy(outcomes, (outcome) => outcome.module_id);

      return {
        ...summaryOf(course),
        prerequisites: courses
          .map(summaryOf)
          .flatMap(({ code: other, title }) =>
            first.includes(other) ? [{ code: other, title }] : [],
          ),
        modules: modules.map((module) => ({
          id: module.id,
          position: module.position,
          title: module.title,
          wordTarget: module.word_target,
          dueAt: module.due_at?.toISOString() ?? null,
          realWorldLens: module.real_world_lens,
          outcomes: (byModule.get(module.id) ?? []).map(
            ({ id, code: outcomeCode, title, description, required, milestone, rubric }) => ({
              id,
              code: outcomeCode,
              title,
              description,
              rubric: rubricFrom(rubric),
              required,
              // The database only accepts these values.
              milestone: milestone as Milestone,
            }),
          ),
        })),
      };
    });
  }
}
