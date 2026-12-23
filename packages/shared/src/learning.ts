/** How much a track for staff can hold. */
export const MAX_LESSONS = 20;
export const MAX_QUESTIONS = 5;
export const MAX_OPTIONS = 6;
export const MAX_SKILLS = 5;
export const MAX_LESSON_FILES = 10;

export interface LessonQuestion {
  /** Stays the same from version to version, as do the IDs of lessons. */
  id: string;
  question: string;
  options: string[];
  /** The place of the right answer in `options`. */
  correct: number;
  /** Shown after an answer, whether it was right or not. */
  explanation: string;
}

export interface TrackLesson {
  id: string;
  title: string;
  minutes: number | null;
  /** Markdown. */
  body: string;
  files: string[];
  questions: LessonQuestion[];
}

export interface TrackContent {
  title: string;
  summary: string;
  skills: string[];
  mandatory: boolean;
  lessons: TrackLesson[];
}
