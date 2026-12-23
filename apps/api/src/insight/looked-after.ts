import type { DB } from '@studio/db';
import type { Transaction } from 'kysely';
import type { Identity } from '../request-context.ts';

/**
 * Enrollments in the cohorts somebody looks after, or all of them for an administrator.
 * Practice cohorts never count. Somebody with one review from another cohort sees that
 * review, not the student (J25).
 */
export const lookedAfter = (trx: Transaction<DB>, identity: Identity) =>
  trx
    .selectFrom('enrollments as e')
    .innerJoin('cohorts as h', 'h.id', 'e.cohort_id')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .where('h.is_sandbox', '=', false)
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
    );
