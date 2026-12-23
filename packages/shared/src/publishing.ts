/** Where a paper is, from the day it is sent in (TDB 1.4 D). */
export const PAPER_STATUSES = [
  'rendering',
  'pending_approval',
  'returned',
  'approved',
  'published',
  /** The author was erased, and chose a copy without their name. Not public yet. */
  'checking',
  'revoked',
] as const;
export type PaperStatus = (typeof PAPER_STATUSES)[number];

/** Who can read an approved paper. The author chooses (FR-PUB-004). */
export const PAPER_VISIBILITIES = ['private', 'link', 'portfolio'] as const;
export type PaperVisibility = (typeof PAPER_VISIBILITIES)[number];

/** The words somebody agrees to when they publish. A new version when the words change. */
export const PUBLISHING_WORDS_VERSION = 'draft-1';

/** The name on a paper that stays after its author was erased (FR-PUB-009). */
export const FORMER_TRAINEE = 'Former RCIL trainee';

/** Where RCIL uses the work of a student (FR-ANL-007). */
export const ADOPTION_KINDS = ['research_brief', 'community_initiative'] as const;
export type AdoptionKind = (typeof ADOPTION_KINDS)[number];
