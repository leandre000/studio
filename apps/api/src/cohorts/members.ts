import type { DB } from '@studio/db';
import { COHORT_STAFF_ROLES, type CourseCode, type Role } from '@studio/shared';
import type { Transaction } from 'kysely';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';

export type CohortStaffRole = (typeof COHORT_STAFF_ROLES)[number];

export const isCohortStaffRole = (role: Role): role is CohortStaffRole =>
  COHORT_STAFF_ROLES.some((known) => known === role);

/** Being in a cohort means following a course there, so without one the choice would be lost. */
export function expectCourse(person: { roles: Role[]; courses: CourseCode[] }): void {
  if (person.roles.includes('student') && person.courses.length === 0) {
    throw new Problem('VALIDATION_FAILED', {
      errors: [{ field: 'body.courses', message: 'Choose a course, or leave the cohort empty' }],
    });
  }
}

/**
 * Puts a student on these courses in this cohort. On a course they already follow they keep
 * their edition and their work, and only the cohort changes (FR-ADM-002).
 */
export async function joinCourses(
  trx: Transaction<DB>,
  userId: string,
  cohortId: string,
  codes: readonly CourseCode[],
): Promise<void> {
  if (codes.length === 0) return;
  const editions = await trx
    .selectFrom('courses as c')
    .innerJoin('course_versions as v', 'v.course_id', 'c.id')
    .where('c.code', 'in', codes)
    .where('v.status', '=', 'published')
    .distinctOn('c.id')
    .select(['c.id as course_id', 'c.code', 'v.id'])
    .orderBy('c.id')
    .orderBy('v.version_no', 'desc')
    .execute();
  const missing = codes.filter((code) => !editions.some((edition) => edition.code === code));
  if (missing.length > 0) {
    throw new Problem('VALIDATION_FAILED', {
      errors: [{ field: 'body.courses', message: `${missing.join(', ')} is not published yet` }],
    });
  }
  const moved = await trx
    .updateTable('enrollments as e')
    .from('course_versions as v')
    .whereRef('v.id', '=', 'e.course_version_id')
    .where('e.user_id', '=', userId)
    .where(
      'v.course_id',
      'in',
      editions.map(({ course_id }) => course_id),
    )
    .set({ cohort_id: cohortId })
    .returning('v.course_id')
    .execute();
  const joined = new Set(moved.map(({ course_id }) => course_id));
  const added = editions.filter(({ course_id }) => !joined.has(course_id));
  if (added.length === 0) return;
  await trx
    .insertInto('enrollments')
    .values(
      added.map(({ id }) => ({
        id: newId(),
        user_id: userId,
        cohort_id: cohortId,
        course_version_id: id,
      })),
    )
    .execute();
}

/** Lets somebody look after a cohort. Access to its students starts with this (FR-AUTH-011). */
export async function joinStaff(
  trx: Transaction<DB>,
  cohortId: string,
  staff: readonly { id: string; role: CohortStaffRole }[],
  assignedBy: string,
): Promise<void> {
  if (staff.length === 0) return;
  await trx
    .insertInto('staff_cohorts')
    .values(
      staff.map(({ id, role }) => ({
        staff_id: id,
        cohort_id: cohortId,
        role,
        assigned_by: assignedBy,
      })),
    )
    .onConflict((conflict) => conflict.doNothing())
    .execute();
}

export async function cohortOrProblem(trx: Transaction<DB>, id: string): Promise<void> {
  const cohort = await trx
    .selectFrom('cohorts')
    .select('id')
    .where('id', '=', id)
    .where('is_sandbox', '=', false)
    .executeTakeFirst();
  if (!cohort) throw new Problem('NOT_FOUND', { detail: 'We could not find that cohort' });
}
