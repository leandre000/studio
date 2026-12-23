import {
  COURSE_CODES,
  MILESTONES,
  type CourseCode,
  type Milestone,
  type RubricRow,
} from '@studio/shared';
import { callApi } from './api.ts';
import type { CourseDetail } from './courses.ts';

type VersionStatus = 'draft' | 'published' | 'retired';

export interface CourseEntry {
  code: CourseCode;
  title: string;
  mayEdit: boolean;
  versions: {
    id: string;
    versionNo: number;
    status: VersionStatus;
    students: number;
    modules: number;
    publishedAt: string | null;
  }[];
}

interface Outcome {
  title: string;
  description: string;
  required: boolean;
  milestone: Milestone;
  rubric: RubricRow[];
}
interface ModuleFacts {
  id: string;
  title: string;
  wordTarget: number | null;
  dueAt: string | null;
  realWorldLens: string | null;
}

export interface CourseVersion {
  id: string;
  code: CourseCode;
  title: string;
  versionNo: number;
  status: VersionStatus;
  mayEdit: boolean;
  students: { versionNo: number; count: number }[];
  revision: number;
  prerequisites: CourseCode[];
  modules: (ModuleFacts & { outcomes: Outcome[] })[];
}

/** Outcomes have no lasting ID in the API, so the page gives them one while it is open. */
export type DraftOutcome = Outcome & { key: string };
export type DraftModule = ModuleFacts & { outcomes: DraftOutcome[] };
export interface Content {
  prerequisites: CourseCode[];
  modules: DraftModule[];
}

export const getCourseVersions = () =>
  callApi<{ courses: CourseEntry[] }>('GET', '/course-versions');
export const getCourseVersion = (id: string) =>
  callApi<CourseVersion>('GET', `/course-versions/${id}`);
export const startDraft = (course: CourseCode) =>
  callApi<{ id: string }>('POST', '/course-versions', { course });
export const discardDraft = (id: string) => callApi('DELETE', `/course-versions/${id}`);
export const publishDraft = (id: string, revision: number) =>
  callApi('POST', `/course-versions/${id}/publish`, { revision });
export const saveDraft = (id: string, revision: number, { prerequisites, modules }: Content) =>
  callApi<{ revision: number }>('PUT', `/course-versions/${id}`, {
    revision,
    prerequisites,
    modules: modules.map((module) => ({
      ...module,
      outcomes: module.outcomes.map(({ title, description, required, milestone, rubric }) => ({
        title,
        description,
        required,
        milestone,
        rubric,
      })),
    })),
  });

export const contentOf = ({ prerequisites, modules }: CourseVersion): Content => ({
  prerequisites,
  modules: modules.map((module) => ({
    ...module,
    outcomes: module.outcomes.map((outcome) => ({ ...outcome, key: crypto.randomUUID() })),
  })),
});

export const newModule = (): DraftModule => ({
  id: crypto.randomUUID(),
  title: '',
  wordTarget: null,
  dueAt: null,
  realWorldLens: null,
  outcomes: [],
});
export const newOutcome = (): DraftOutcome => ({
  key: crypto.randomUUID(),
  title: '',
  description: '',
  required: true,
  milestone: 'literature_review',
  rubric: [],
});

/** The list with the item at `from` one place up or down. */
export function moved<T>(items: readonly T[], from: number, by: -1 | 1): T[] {
  const next = [...items];
  next.splice(from + by, 0, ...next.splice(from, 1));
  return next;
}

/**
 * Milestones that would show "Not part of this course" (TDB 4.3). The last one, checked by
 * staff, is about every outcome, so it always counts.
 */
export const unusedMilestones = ({ modules }: Content): Milestone[] =>
  MILESTONES.filter(
    (milestone) =>
      milestone !== 'staff_verification' &&
      !modules.some(({ outcomes }) =>
        outcomes.some((outcome) => outcome.required && outcome.milestone === milestone),
      ),
  );

/** The draft the way the course page of a student shows a course. */
export function asStudentsSee(
  { code, title }: Pick<CourseVersion, 'code' | 'title'>,
  { prerequisites, modules }: Content,
  titles: ReadonlyMap<string, string>,
): CourseDetail {
  return {
    code,
    title,
    position: COURSE_CODES.indexOf(code) + 1,
    enrolled: true,
    outcomeCount: modules.reduce((sum, { outcomes }) => sum + outcomes.length, 0),
    prerequisites: prerequisites.map((before) => ({
      code: before,
      title: titles.get(before) ?? before,
    })),
    modules: modules.map((module, index) => ({
      ...module,
      position: index + 1,
      title: module.title || 'Module without a title',
      outcomes: module.outcomes.map(({ key, ...outcome }, place) => ({
        ...outcome,
        id: key,
        title: outcome.title || 'Outcome without a title',
        code: `${index + 1}.${place + 1}`,
      })),
    })),
  };
}
