import type { DB } from '@studio/db';
import { MILESTONES, type CourseCode, type OutcomeState } from '@studio/shared';
import { sql, type Expression, type Transaction } from 'kysely';

/**
 * Every outcome on these enrollments, with how far its best evidence is. The one definition,
 * for the student, for staff and for what is counted (TDB 4.3).
 */
export const outcomesOn = (trx: Transaction<DB>, enrollmentIds: Expression<string>) =>
  trx
    .selectFrom('enrollments as e')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .innerJoin('modules as m', 'm.course_version_id', 'v.id')
    .innerJoin('outcomes as o', 'o.module_id', 'm.id')
    .leftJoin(
      (eb) =>
        eb
          .selectFrom('evidence_links as l')
          .innerJoin('artifacts as a', 'a.id', 'l.artifact_id')
          .where('a.enrollment_id', 'in', enrollmentIds)
          .where('a.deleted_at', 'is', null)
          .where('a.status', 'not in', ['uploading', 'quarantined'])
          .select(['l.outcome_id', 'a.id', 'a.enrollment_id', 'a.status', 'a.verified_version'])
          .as('a'),
      (join) => join.onRef('a.outcome_id', '=', 'o.id').onRef('a.enrollment_id', '=', 'e.id'),
    )
    .where('e.id', 'in', enrollmentIds)
    .groupBy(['e.id', 'o.id', 'm.id', 'c.id'])
    .orderBy('c.sequence_no')
    .orderBy('m.position')
    .orderBy('o.code')
    .select([
      'e.id as enrollment_id',
      sql<CourseCode>`c.code`.as('course'),
      'c.title as course_title',
      'm.due_at',
      'o.id',
      'o.code',
      'o.title',
      'o.required',
      'o.milestone',
      sql<OutcomeState>`CASE
        WHEN bool_or(a.verified_version IS NOT NULL) THEN 'verified'
        WHEN bool_or(a.status = 'revision_needed') THEN 'revision_needed'
        WHEN bool_or(a.status = 'under_review') THEN 'under_review'
        WHEN bool_or(a.status = 'peer_reviewed') THEN 'peer_reviewed'
        WHEN count(a.id) > 0 THEN 'draft'
        ELSE 'empty' END`.as('state'),
    ]);

/** The same for all courses of one person. */
export const outcomesOf = (trx: Transaction<DB>, userId: string) =>
  outcomesOn(trx, sql`(SELECT id FROM enrollments WHERE user_id = ${userId})`);

export type OutcomeRow = Awaited<ReturnType<ReturnType<typeof outcomesOf>['execute']>>[number];

export const isVerified = ({ state }: OutcomeRow) => state === 'verified';

/** A course is complete once everything it requires is verified. */
export const isComplete = (outcomes: OutcomeRow[]): boolean => {
  const required = outcomes.filter((outcome) => outcome.required);
  return required.length > 0 && required.every(isVerified);
};

/**
 * The milestones of one course, and how far each is. Staff verification needs every required
 * outcome, whichever milestone it names (FR-MIL-002). One that nothing is required for is not
 * part of the course.
 */
export const milestonesOf = (outcomes: OutcomeRow[]) =>
  MILESTONES.map((name) => {
    const required = outcomes.filter(
      (one) => one.required && (name === 'staff_verification' || one.milestone === name),
    );
    return { name, required: required.length, verified: required.filter(isVerified).length };
  });
