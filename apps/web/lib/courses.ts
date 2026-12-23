import type { CourseCode, Milestone, RubricRow } from '@studio/shared';
import { callApi } from './api.ts';

export interface CourseSummary {
  code: CourseCode;
  title: string;
  position: number;
  enrolled: boolean;
  outcomeCount: number;
}

export interface Module {
  id: string;
  position: number;
  title: string;
  wordTarget: number | null;
  dueAt: string | null;
  realWorldLens: string | null;
  outcomes: {
    id: string;
    code: string;
    title: string;
    /** What the student will be able to do. */
    description: string;
    rubric: RubricRow[];
    required: boolean;
    milestone: Milestone;
  }[];
}

export interface CourseDetail extends CourseSummary {
  prerequisites: { code: CourseCode; title: string }[];
  modules: Module[];
}

/** Addresses write the space in a code as a dash. */
export const slugOf = (code: string): string => code.replace(' ', '-');

export const pictureOf = (code: string) => `course-${code.slice(-3)}` as const;

export const countOf = (count: number, one: string): string =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : `${one}s`}`;

export const getPathway = () => callApi<{ courses: CourseSummary[] }>('GET', '/courses');

export const getCourse = (code: string) => callApi<CourseDetail>('GET', `/courses/${slugOf(code)}`);

/** Deadlines are days in Rwanda, wherever the reader is. */
export const inKigali = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'Africa/Kigali' });

const DAY = inKigali({ day: 'numeric', month: 'long' });
export const dayInKigali = (time: string): string => DAY.format(new Date(time));
