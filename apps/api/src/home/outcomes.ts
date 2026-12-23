import type { DB } from '@studio/db';
import { MILESTONES, type CourseCode, type OutcomeState } from '@studio/shared';
import { sql, type Transaction } from 'kysely';

/** Every outcome of the person's courses, with how far its best evidence is. */
export const outcomesOf = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('enrollments as e')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .innerJoin('modules as m', 'm.course_version_id', 'v.id')
    .innerJoin('outcomes as o', 'o.module_id', 'm.id')
    .leftJoin('evidence_links as l', 'l.outcome_id', 'o.id')
    .leftJoin('artifacts as a', (join) =>
      join
        .onRef('a.id', '=', 'l.artifact_id')
        .on('a.owner_id', '=', userId)
        .on('a.deleted_at', 'is', null)
        .on('a.status', 'not in', ['uploading', 'quarantined']),
    )
    .where('e.user_id', '=', userId)
    .groupBy(['o.id', 'm.id', 'c.id'])
    .orderBy('m.position')
    .orderBy('o.code')
    .select([
      sql<CourseCode>`c.code`.as('course'),
      'c.title as course_title',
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

export type OutcomeRow = Awaited<ReturnType<ReturnType<typeof outcomesOf>['execute']>>[number];

export const isVerified = ({ state }: OutcomeRow) => state === 'verified';

/** A course is complete once everything it requires is verified. */
export const isComplete = (outcomes: OutcomeRow[]): boolean => {
  const required = outcomes.filter((outcome) => outcome.required);
  return required.length > 0 && required.every(isVerified);
};

/** The milestones of one course, and how far each is. */
export const milestonesOf = (outcomes: OutcomeRow[]) =>
  MILESTONES.map((name) => {
    const required = outcomes.filter((one) => one.milestone === name && one.required);
    return { name, required: required.length, verified: required.filter(isVerified).length };
  });
