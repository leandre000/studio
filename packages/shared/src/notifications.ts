/** What somebody is told about, in the studio and by email (FR-NTF-001). */
export const NOTIFICATION_KINDS = [
  'evidence_verified',
  'revision_requested',
  'new_feedback',
  'review_assigned',
  'review_due',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
