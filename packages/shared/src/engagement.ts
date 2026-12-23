/** What a student can earn (FR-ENG-002). */
export const ACHIEVEMENTS = [
  'first_500_words',
  'first_verified_outcome',
  'field_photographer',
  'data_wrangler',
  'revision_champion',
  'course_complete',
  'first_publication',
] as const;
export type Achievement = (typeof ACHIEVEMENTS)[number];

/** What gets a celebration (FR-ENG-003), the biggest first. */
export const MOMENT_KINDS = ['course', 'milestone', 'outcome', 'achievement'] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];
