export const LIVE_MODES = ['learning', 'presentation'] as const;
export type LiveMode = (typeof LIVE_MODES)[number];

export const LIVE_STATUSES = ['scheduled', 'live', 'ended', 'cancelled'] as const;
export type LiveStatus = (typeof LIVE_STATUSES)[number];

/** What the class screen can show. */
export const LIVE_SCREENS = ['blank', 'spotlight', 'slides', 'summary'] as const;
export type LiveScreen = (typeof LIVE_SCREENS)[number];

/** How far a student is with an exercise. */
export const EXERCISE_PROGRESS = ['not_started', 'writing', 'done'] as const;
export type ExerciseProgress = (typeof EXERCISE_PROGRESS)[number];

/** The most of a student's writing that goes to the class screen at once. */
export const MAX_FRAME_BYTES = 64 * 1024;
