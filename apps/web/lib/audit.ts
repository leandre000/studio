import type { AuditGroup } from '@studio/shared';
import { callApi } from './api.ts';
import { inKigali } from './courses.ts';

export interface AuditEntry {
  id: string;
  at: string;
  action: string;
  actorId: string | null;
  targetType: string | null;
  targetId: string | null;
}
export interface AuditPage {
  entries: AuditEntry[];
  next: string | null;
}
export interface AuditFilter {
  day?: string;
  group?: AuditGroup;
  about?: string;
}

export const getAuditPage = (query: string) => callApi<AuditPage>('GET', `/audit-log?${query}`);
export const exportAudit = (filter: AuditFilter) =>
  callApi<AuditPage>('POST', '/audit-log/export', filter);

export const GROUP_NAMES: Record<AuditGroup, string> = {
  sign_in: 'Signing in',
  people: 'People and cohorts',
  reviews: 'Reviews and workbooks',
  courses: 'Courses and files',
  live: 'Live sessions',
  publishing: 'Papers, portfolios and reports',
  administration: 'Settings and exports',
};

const ACTION_NAMES = new Map([
  ['auth.sign_in', 'Signed in'],
  ['auth.sign_in_failed', 'Failed sign-in'],
  ['auth.sign_out', 'Signed out'],
  ['auth.sign_out_others', 'Signed out other devices'],
  ['auth.locked', 'Account locked for a while'],
  ['auth.mfa_on', 'Two-step sign-in turned on'],
  ['auth.mfa_off', 'Two-step sign-in turned off'],
  ['auth.mfa_passed', 'Two-step code accepted'],
  ['auth.mfa_failed', 'Wrong two-step code'],
  ['auth.password_failed', 'Wrong password while signed in'],
  ['auth.recovery_code_used', 'Recovery code used'],
  ['auth.reset_requested', 'New password asked for'],
  ['auth.password_reset', 'New password chosen'],
  ['auth.invitation_accepted', 'Invitation accepted'],
  ['user.changed_own_name', 'Changed their own name'],
  ['users.invited', 'Person invited'],
  ['users.invited_again', 'Person invited again'],
  ['users.link_given', 'Link to hand over made'],
  ['users.renamed', 'Person renamed'],
  ['users.roles_changed', 'Roles changed'],
  ['users.email_change_requested', 'New email asked for'],
  ['users.email_changed', 'Email changed'],
  ['users.deactivated', 'Account turned off'],
  ['users.reactivated', 'Account turned on'],
  ['cohorts.created', 'Cohort made'],
  ['cohorts.changed', 'Cohort changed'],
  ['cohorts.staff_changed', 'Staff of a cohort changed'],
  ['cohorts.student_placed', 'Student put on courses'],
  ['pulse.opened', 'Pulse opened for a cohort'],
  ['pulse.closed', 'Pulse closed for a cohort'],
  ['review.verified', 'Evidence verified'],
  ['review.revision_requested', 'Change asked for'],
  ['review.assigned', 'Review assigned'],
  ['peer_review.opened', 'Draft opened to classmates'],
  ['peer_review.closed', 'Draft closed to classmates'],
  ['workbook.section_assigned', 'Workbook section given to a reviewer'],
  ['course.draft_started', 'Course draft started'],
  ['course.draft_deleted', 'Course draft thrown away'],
  ['course.published', 'Course version published'],
  ['resource.removed', 'Teaching file taken away'],
  ['learning.completion_viewed', 'Looked at who finished staff lessons'],
  ['learning.draft_started', 'Staff lessons: draft started'],
  ['learning.draft_deleted', 'Staff lessons: draft thrown away'],
  ['learning.published', 'Staff lessons published'],
  ['learning.retired', 'Staff lessons taken away'],
  ['live.started', 'Live session started'],
  ['live.ended', 'Live session ended'],
  ['live.spotlight', 'Work shown to the class'],
  ['live.code_issued', 'Class screen code made'],
  ['live.code_revoked', 'Class screens turned off'],
  ['publication.sent_in', 'Paper sent in'],
  ['publication.returned', 'Paper sent back for a change'],
  ['publication.approved', 'Paper approved'],
  ['publication.copy_checked', 'Copy without a name approved'],
  ['publication.published', 'Paper published'],
  ['publication.unpublished', 'Paper no longer shared'],
  ['publication.revoked', 'Paper taken back'],
  ['publication.adopted', 'Paper used by RCIL'],
  ['publication.adoption_removed', 'Use of a paper taken back'],
  ['portfolio.link_created', 'Portfolio link made'],
  ['portfolio.link_revoked', 'Portfolio page closed'],
  ['report.created', 'Report made'],
  ['report.downloaded', 'Report downloaded'],
  ['report.released', 'Report released to a funder'],
  ['report.withdrawn', 'Report withdrawn from a funder'],
  ['settings.changed', 'Studio settings changed'],
  ['audit.exported', 'Audit log exported'],
  ['data.exported', "A person's data exported"],
  ['data.erased', 'Person erased'],
  ['ai.request', 'AI request'],
]);
/** An action without words here is shown the way it is stored. */
export const nameOf = (action: string): string => ACTION_NAMES.get(action) ?? action;

const KINDS = new Map([
  ['artifact', 'evidence'],
  ['course_version', 'course'],
  ['learning_track', 'track'],
  ['live_session', 'live'],
  ['review_item', 'review'],
  ['teaching_resource', 'file'],
  ['workbook_section', 'section'],
]);
/** Such as "user 7c1e". The end of an ID is enough to tell two apart, and to look for it. */
export const shortId = (type: string | null, id: string): string =>
  `${KINDS.get(type ?? '') ?? type ?? 'item'} ${id.slice(-4)}`;

const DAY = inKigali({ day: 'numeric', month: 'short', year: 'numeric' });
const TIME = inKigali({ timeStyle: 'medium' });
export const dayOf = ({ at }: AuditEntry): string => DAY.format(new Date(at));
export const timeOf = ({ at }: AuditEntry): string => TIME.format(new Date(at));

/** IDs, times and names from the list above, so nothing in it needs quotes. */
export const asCsv = (entries: readonly AuditEntry[]): string =>
  [
    'time,action,by,kind,on',
    ...entries.map(({ at, action, actorId, targetType, targetId }) =>
      [at, action, actorId ?? '', targetType ?? '', targetId ?? ''].join(','),
    ),
  ].join('\r\n');
