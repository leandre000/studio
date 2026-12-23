import type { Role } from './constants.ts';

/**
 * How far a role's permission reaches. The route guard checks the role; the
 * service and row-level security check the reach (TDB 5.3).
 */
export type Reach =
  | 'any'
  /** Rows the person owns. */
  | 'own'
  /** Cohorts the person holds in `staff_cohorts`. */
  | 'cohort'
  /** Assigned cohorts, plus any single item assigned for review. */
  | 'assigned'
  /** The cohort the student is enrolled in. */
  | 'enrolled'
  /** Reports an administrator has released to this funder. */
  | 'released'
  /** Only the host of the session. */
  | 'host';

type Grants = Partial<Record<Role, Reach>>;

/** The one definition of who may do what. API guards and the interface both read it. */
export const PERMISSIONS = {
  'workbook.edit': { student: 'own' },
  'workbook.read_student': { reviewer: 'assigned', course_lead: 'assigned', admin: 'any' },
  /** Administrators read, and leave the comments to the staff of the cohort. */
  'workbook.comment': { reviewer: 'assigned', course_lead: 'assigned' },
  'evidence.upload': { student: 'own' },
  'review.decide': { reviewer: 'assigned', course_lead: 'assigned', admin: 'any' },
  'review.assign': { course_lead: 'cohort', admin: 'any' },
  'peer_review.enable': { course_lead: 'cohort', admin: 'any' },
  'peer_review.give': { student: 'enrolled' },
  /** Good news of the cohort (FR-ENG-005). */
  'pulse.read': { student: 'enrolled' },
  'pulse.open': { course_lead: 'cohort', admin: 'any' },
  'cohort.assign_staff': { admin: 'any' },
  'course.edit': { course_lead: 'own', admin: 'any' },
  /** Files for the modules of a course. Taking one away: the person who added it, or `any`. */
  'resource.manage': { reviewer: 'own', course_lead: 'own', admin: 'any' },
  'publication.approve': { course_lead: 'cohort', admin: 'any' },
  'portfolio.show_artifact': { student: 'own' },
  'users.manage': { admin: 'any' },
  'audit.read': { admin: 'any' },
  'settings.manage': { admin: 'any' },
  /** Reviewers see the averages, and of the people only themselves. */
  'analytics.read': { reviewer: 'cohort', course_lead: 'cohort', admin: 'any' },
  'impact.read': { reviewer: 'any', course_lead: 'any', admin: 'any', funder: 'any' },
  'report.generate': { course_lead: 'cohort', admin: 'any' },
  'report.release': { admin: 'any' },
  'report.download': { course_lead: 'cohort', admin: 'any', funder: 'released' },
  'live.host': { reviewer: 'any', course_lead: 'any', admin: 'any' },
  'live.join': { student: 'enrolled', reviewer: 'any', course_lead: 'any', admin: 'any' },
  'live.project': { reviewer: 'host', course_lead: 'host', admin: 'host' },
  'learning.use': { reviewer: 'any', course_lead: 'any', admin: 'any' },
  'learning.author': { course_lead: 'own', admin: 'any' },
  'learning.read_completion': { reviewer: 'own', course_lead: 'cohort', admin: 'any' },
  'ai.enable': { admin: 'any' },
} as const satisfies Record<string, Grants>;

export type Permission = keyof typeof PERMISSIONS;

/**
 * Every reach the person's roles give for this permission. An empty list means
 * no access. Someone with several roles may use whichever role allows the action.
 */
export function reachOf(roles: readonly Role[], permission: Permission): Reach[] {
  const grants = new Map(Object.entries(PERMISSIONS[permission]) as [Role, Reach][]);
  const reaches = roles.map((role) => grants.get(role)).filter((reach) => reach !== undefined);
  return [...new Set(reaches)];
}

export function can(roles: readonly Role[], permission: Permission): boolean {
  return reachOf(roles, permission).length > 0;
}
