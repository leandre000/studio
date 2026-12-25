/** What a student can upload (FR-EVD-004, FR-EVD-011), by the ending of the file name. */
export const FILE_TYPES = [
  'csv',
  'xlsx',
  'r',
  'rmd',
  'pdf',
  'docx',
  'pptx',
  'txt',
  'md',
  'png',
  'jpg',
  'heic',
  'zip',
] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const PICTURE_TYPES = ['png', 'jpg', 'heic'] as const satisfies readonly FileType[];
export const isPicture = (type: FileType): boolean => PICTURE_TYPES.some((known) => known === type);

/**
 * How uploads are kept safe. `on`: a scanner looks at every file. `test_data`: nothing does, so
 * only made-up files may come in. `safe_files`: students add only what is made new here, which
 * is every photo, or cannot run at all (docs/decisions.md).
 */
export const SCANNING = ['on', 'test_data', 'safe_files'] as const;
export type Scanning = (typeof SCANNING)[number];
const SAFE_TYPES: readonly FileType[] = [...PICTURE_TYPES, 'csv'];
/** Whether a student may add this type now. */
export const studentsMayAdd = (type: FileType, scanning: Scanning): boolean =>
  scanning !== 'safe_files' || SAFE_TYPES.includes(type);

export const MAX_EVIDENCE_BYTES = 25 * 1024 * 1024;

const SAME_TYPE = new Map<string, FileType>([
  ['jpeg', 'jpg'],
  ['heif', 'heic'],
  ['markdown', 'md'],
]);

/** The type a file name stands for, or nothing when that type is not accepted. */
export function fileTypeOf(name: string): FileType | undefined {
  const ending = /\.([a-z]+)$/i.exec(name.trim())?.[1]?.toLowerCase();
  if (!ending) return undefined;
  return SAME_TYPE.get(ending) ?? FILE_TYPES.find((type) => type === ending);
}

export const ARTIFACT_STATUSES = [
  'uploading',
  'quarantined',
  'draft',
  'under_review',
  'peer_reviewed',
  'revision_needed',
  'verified',
] as const;
export type ArtifactStatus = (typeof ARTIFACT_STATUSES)[number];

/** Not sent for review yet. Classmates may see it now, if the course lead allows that. */
export const isDraft = (status: ArtifactStatus): boolean =>
  status === 'draft' || status === 'peer_reviewed';

export const VERSION_STATES = ['uploading', 'checking', 'rejected', 'ready'] as const;
export type VersionState = (typeof VERSION_STATES)[number];

/** Why a file was not accepted. */
export const REJECTIONS = [
  'missing',
  'too_large',
  'wrong_content',
  'not_utf8',
  'unreadable',
  'macros',
  'unsafe_archive',
  'malware',
  'check_failed',
] as const;
export type Rejection = (typeof REJECTIONS)[number];

/** How far an outcome is (FR-EVD-006). */
export const COVERAGE_STATES = ['empty', 'has_evidence', 'verified'] as const;
export type CoverageState = (typeof COVERAGE_STATES)[number];

/** How far the best evidence of an outcome is, as the home page shows it. */
export const OUTCOME_STATES = [
  'empty',
  'draft',
  'under_review',
  'peer_reviewed',
  'revision_needed',
  'verified',
] as const;
export type OutcomeState = (typeof OUTCOME_STATES)[number];
