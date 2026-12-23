import type { CourseCode, Milestone, OutcomeState } from '@studio/shared';
import type { HealthStatus } from '@studio/ui';
import { callApi } from './api.ts';
import { countOf } from './courses.ts';

type HealthReason =
  { kind: 'quiet' | 'late'; days: number } | { kind: 'old_requests'; count: number };

export interface MilestoneProgress {
  name: Milestone;
  required: number;
  verified: number;
}

export interface Student {
  id: string;
  fullName: string;
  cohorts: { id: string; name: string }[];
  health: HealthStatus;
  reasons: HealthReason[];
  openRequests: number;
  waitingForReview: number;
  toCheck: number;
  lastWroteAt: string | null;
  courses: {
    enrollmentId: string;
    code: CourseCode;
    title: string;
    required: number;
    verified: number;
    milestones: MilestoneProgress[];
  }[];
}

export interface StudentProfile extends Student {
  outcomes: { id: string; course: CourseCode; code: string; title: string; state: OutcomeState }[];
  workbooks: {
    id: string;
    course: CourseCode;
    title: string;
    wordCount: number;
    wordTarget: number | null;
    updatedAt: string;
    toCheck: number;
  }[];
  drafts: { id: string; title: string; isOpenToClassmates: boolean }[];
  mayOpenDrafts: boolean;
  history: {
    kind: 'sent' | 'verified' | 'revision_requested';
    reviewId: string;
    title: string;
    versionNo: number;
    at: string;
    by: string | null;
  }[];
}

export interface Analytics {
  targetHours: number;
  weekendsPaused: boolean;
  averageHours: number | null;
  answered: number;
  weeks: { startsOn: string; averageHours: number | null; answered: number }[];
  waiting: number;
  words: number;
  files: number;
  courses: {
    code: CourseCode;
    title: string;
    students: number;
    completed: number;
    required: number;
    verified: number;
  }[];
  reviewers: {
    id: string;
    fullName: string;
    averageHours: number | null;
    waiting: number;
    revisionsClosed: number;
    verified: number;
  }[];
}

export const getStudents = () => callApi<{ students: Student[] }>('GET', '/students');
export const getStudent = (id: string) => callApi<StudentProfile>('GET', `/students/${id}`);
export const getAnalytics = (query: string) => callApi<Analytics>('GET', `/analytics?${query}`);

/** Every cohort these students are in, by name. */
export const cohortsOf = (students: Student[]) =>
  [
    ...new Map(students.flatMap(({ cohorts }) => cohorts).map((one) => [one.id, one])).values(),
  ].sort((one, other) => one.name.localeCompare(other.name));

export const inCohort = (students: Student[], cohortId: string) =>
  cohortId === ''
    ? students
    : students.filter(({ cohorts }) => cohorts.some(({ id }) => id === cohortId));

const wordsFor = (reason: HealthReason): string => {
  switch (reason.kind) {
    case 'quiet':
      return `No writing or evidence for ${countOf(reason.days, 'day')}`;
    case 'late':
      return `Work is ${countOf(reason.days, 'day')} past its deadline`;
    case 'old_requests':
      return reason.count === 1
        ? 'A change was asked for over a week ago'
        : `${reason.count} changes were asked for over a week ago`;
  }
};

/** Why staff might talk to somebody, or else what is going on. */
export function whyOf({ reasons, openRequests, waitingForReview, courses }: Student): string {
  if (reasons.length > 0) return `${reasons.map(wordsFor).join('. ')}.`;
  if (openRequests > 0) return `${countOf(openRequests, 'change')} asked for.`;
  if (waitingForReview > 0) return `${countOf(waitingForReview, 'piece')} waiting for review.`;
  const isDone = courses.every(({ required, verified }) => required > 0 && verified === required);
  return isDone ? 'Everything is verified.' : 'Nothing waits.';
}

/** Such as "14 h". Below ten hours, half an hour matters. */
export const hoursText = (hours: number | null): string =>
  hours === null ? 'None yet' : `${hours < 10 ? hours : Math.round(hours)} h`;
