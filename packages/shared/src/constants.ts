/** Fixed vocabularies. The database CHECK constraints use the same values (TDB 4.3). */

export const ROLES = ['student', 'reviewer', 'course_lead', 'admin', 'funder'] as const;
export type Role = (typeof ROLES)[number];

/** Roles that must use two-step sign-in (FR-AUTH-005, C2 in DECISIONS-PENDING). */
export const MFA_REQUIRED_ROLES = [
  'reviewer',
  'course_lead',
  'admin',
] as const satisfies readonly Role[];

export const THEMES = ['system', 'blue', 'dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];

/**
 * The privacy notice people are shown. Change it whenever the text changes, and everyone is
 * asked again. The texts are in the web app: the privacy screen and the policies.
 */
export const PRIVACY_NOTICE_VERSION = 'pilot-1';

/** Roles a person can hold for a cohort in `staff_cohorts`. */
export const COHORT_STAFF_ROLES = ['reviewer', 'course_lead'] as const satisfies readonly Role[];

export const MILESTONES = [
  'literature_review',
  'methodology',
  'data_protocols',
  'analysis_plan',
  'evidence_synthesis',
  'staff_verification',
] as const;
export type Milestone = (typeof MILESTONES)[number];

/** How far along a section of a workbook is (FR-WBK-006). */
export const MATURITIES = ['outline', 'drafting', 'revising', 'final'] as const;
export type Maturity = (typeof MATURITIES)[number];

export const COURSE_CODES = [
  'RES 101',
  'RES 202',
  'RES 303',
  'RES 404',
  'RES 505',
  'RES 606',
] as const;
export type CourseCode = (typeof COURSE_CODES)[number];

export const ERROR_CODES = [
  'AI_DISABLED',
  'ALREADY_VERIFIED_LOCKED',
  'AUTH_MFA_REQUIRED',
  'AUTH_REQUIRED',
  'CONFLICT_REVISION',
  'FEATURE_DISABLED',
  'FILE_REJECTED',
  'FORBIDDEN',
  'INTERNAL',
  'LIVE_NOT_ACTIVE',
  'NOT_FOUND',
  'PREREQUISITE_UNMET',
  'RATE_LIMITED',
  'SHARE_NOT_CONSENTED',
  'VALIDATION_FAILED',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
