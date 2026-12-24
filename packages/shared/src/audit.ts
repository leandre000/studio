/** What the audit log can be filtered by, and how the actions of each group begin. */
export const AUDIT_GROUPS = {
  sign_in: ['auth.'],
  people: ['user.', 'users.', 'cohorts.', 'pulse.'],
  reviews: ['review.', 'peer_review.', 'workbook.'],
  courses: ['course.', 'resource.', 'learning.'],
  publishing: ['publication.', 'portfolio.', 'report.'],
  live: ['live.'],
  administration: ['settings.', 'audit.', 'data.', 'ai.'],
} as const satisfies Record<string, readonly string[]>;
export type AuditGroup = keyof typeof AUDIT_GROUPS;
