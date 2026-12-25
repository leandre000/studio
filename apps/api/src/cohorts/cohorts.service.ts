import type { CourseCode } from '@studio/shared';
import { sql } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { CohortList } from './cohorts.controller.ts';
import { cohortOrProblem, joinCourses, joinStaff, type CohortStaffRole } from './members.ts';

export interface CohortFacts {
  name: string;
  startsOn: string;
  endsOn: string | null;
}

type StaffPlace = CohortList['cohorts'][number]['staff'][number];

const columnsOf = ({ name, startsOn, endsOn }: CohortFacts) => ({
  name,
  starts_on: startsOn,
  ends_on: endsOn,
});

/** Cohorts, and who is in them (FR-ADM-003). */
export class CohortsService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(admin: Identity): Promise<CohortList> {
    return this.#database.as(admin, async (trx) => {
      const cohorts = await trx
        .selectFrom('cohorts as h')
        .where('h.is_sandbox', '=', false)
        .select((eb) => [
          'h.id',
          'h.name',
          sql<string>`h.starts_on::text`.as('starts_on'),
          sql<string | null>`h.ends_on::text`.as('ends_on'),
          eb
            .selectFrom('enrollments as e')
            .whereRef('e.cohort_id', '=', 'h.id')
            .select(sql<number>`count(DISTINCT e.user_id)::int`.as('n'))
            .as('students'),
          sql<StaffPlace[]>`ARRAY(
            SELECT json_build_object('id', staff_id, 'role', role)
              FROM staff_cohorts WHERE cohort_id = h.id ORDER BY staff_id, role)`.as('staff'),
        ])
        .orderBy('h.starts_on', 'desc')
        .orderBy('h.id')
        .execute();
      const staff = await trx
        .selectFrom('users as u')
        .innerJoin('user_roles as r', 'r.user_id', 'u.id')
        .where('u.deleted_at', 'is', null)
        .where('u.status', '<>', 'deactivated')
        .where('r.role', 'in', ['reviewer', 'course_lead'])
        .select(['u.id', 'u.full_name', 'r.role'])
        .orderBy('u.full_name')
        .orderBy('u.id')
        .orderBy('r.role')
        .execute();
      return {
        cohorts: cohorts.map((row) => ({
          id: row.id,
          name: row.name,
          startsOn: row.starts_on,
          endsOn: row.ends_on,
          students: row.students ?? 0,
          staff: row.staff,
        })),
        staff: staff.map((row) => ({
          id: row.id,
          fullName: row.full_name,
          role: row.role as CohortStaffRole,
        })),
      };
    });
  }

  async create(admin: Identity, facts: CohortFacts, address: string | undefined): Promise<string> {
    const id = newId();
    await this.#database.as(admin, async (trx) => {
      await trx
        .insertInto('cohorts')
        .values({ id, ...columnsOf(facts) })
        .execute();
      await writeAudit(trx, {
        action: 'cohorts.created',
        actorId: admin.userId,
        target: { type: 'cohort', id },
        address,
      });
    });
    return id;
  }

  async change(
    admin: Identity,
    id: string,
    facts: CohortFacts,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(admin, async (trx) => {
      await cohortOrProblem(trx, id);
      await trx.updateTable('cohorts').set(columnsOf(facts)).where('id', '=', id).execute();
      await writeAudit(trx, {
        action: 'cohorts.changed',
        actorId: admin.userId,
        target: { type: 'cohort', id },
        address,
      });
    });
  }

  /** Who looks after a cohort. Whoever is left out loses access to its students at once. */
  async setStaff(
    admin: Identity,
    id: string,
    staff: readonly StaffPlace[],
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(admin, async (trx) => {
      await cohortOrProblem(trx, id);
      const keys = staff.map((place) => `${place.id} ${place.role}`);
      const { rows } = await sql<{ n: number }>`
        SELECT count(*)::int AS n FROM user_roles
         WHERE user_id || ' ' || role = ANY(${keys})`.execute(trx);
      if (rows[0]?.n !== new Set(keys).size) {
        throw new Problem('VALIDATION_FAILED', {
          errors: [{ field: 'body.staff', message: 'Somebody here does not have that role' }],
        });
      }
      const before = await trx
        .deleteFrom('staff_cohorts')
        .where('cohort_id', '=', id)
        .returning(['staff_id as id', 'role'])
        .execute();
      await joinStaff(trx, id, staff, admin.userId);
      await writeAudit(trx, {
        action: 'cohorts.staff_changed',
        actorId: admin.userId,
        target: { type: 'cohort', id },
        detail: { from: before, to: staff },
        address,
      });
    });
  }

  /** Puts students on courses in a cohort. Nobody moves when one of them cannot. */
  async placeStudents(
    admin: Identity,
    {
      cohortId,
      students,
      courses,
    }: { cohortId: string; students: string[]; courses: CourseCode[] },
    address: string | undefined,
  ): Promise<void> {
    const ids = [...new Set(students)];
    await this.#database.as(admin, async (trx) => {
      await cohortOrProblem(trx, cohortId);
      const found = await trx
        .selectFrom('users as u')
        .innerJoin('user_roles as r', 'r.user_id', 'u.id')
        .where('u.id', 'in', ids)
        .where('u.deleted_at', 'is', null)
        .where('r.role', '=', 'student')
        .select('u.id')
        .execute();
      if (found.length !== ids.length) {
        throw new Problem('NOT_FOUND', { detail: 'We could not find that student' });
      }
      for (const { id } of found) {
        await joinCourses(trx, id, cohortId, courses);
        await writeAudit(trx, {
          action: 'cohorts.student_placed',
          actorId: admin.userId,
          target: { type: 'user', id },
          detail: { cohortId, courses },
          address,
        });
      }
    });
  }
}
