import type { CourseCode, Maturity } from '@studio/shared';
import { callApi } from './api.ts';
import { allOnDevice, changeOnDevice, getOrKept, keepOnDevice } from './offline.ts';

export interface WorkbookSummary {
  id: string;
  title: string;
  courseCode: CourseCode;
  wordTarget: number | null;
  wordCount: number;
  activeSeconds: number;
  updatedAt: string;
}

export interface SavedSection {
  revision: number;
  wordCount: number;
  maturity: Maturity;
  updatedAt: string;
}

export interface Section extends SavedSection {
  id: string;
  position: number;
  title: string;
  contentMd: string;
  /** Somebody besides the staff of the cohort. Only shown to those who decide it. */
  reviewer: { id: string; fullName: string } | null;
}

export interface Workbook extends WorkbookSummary {
  mine: boolean;
  mayAssign: boolean;
  student: string;
  sections: Section[];
}

export interface Version {
  id: string;
  revision: number;
  wordCount: number;
  createdAt: string;
}

export interface SectionChange {
  contentMd?: string;
  maturity?: Maturity;
  keepBoth?: true;
}

export const getWorkbooks = () => callApi<{ workbooks: WorkbookSummary[] }>('GET', '/workbooks');

export const openWorkbook = (moduleId: string) =>
  callApi<{ id: string }>('POST', '/workbooks', { moduleId });

/** Without a connection, the copy on this device. */
export const getWorkbook = async (id: string): Promise<Workbook> => {
  const workbook = await getOrKept<Workbook>(`/workbooks/${id}`);
  await keepOnDevice(`/workbooks/${id}`, workbook);
  return workbook;
};
/** Somebody else's, which never stays on the device of the reader. */
export const readWorkbook = (id: string) => callApi<Workbook>('GET', `/workbooks/${id}`);

export interface AssignedSection {
  id: string;
  workbookId: string;
  title: string;
  moduleTitle: string;
  courseCode: CourseCode;
  student: string;
  wordCount: number;
  assignedAt: string;
}
export const getAssignedSections = () =>
  callApi<{ sections: AssignedSection[] }>('GET', '/workbook-sections/assigned');

export const assignSection = (
  workbookId: string,
  sectionId: string,
  reviewerId: string | null,
): Promise<void> => callApi('PUT', `${pathOf(workbookId, sectionId)}/reviewer`, { reviewerId });

export const getKeptWorkbooks = () => allOnDevice<Workbook>('/workbooks/');

export const sendHeartbeat = (id: string) => callApi('POST', `/workbooks/${id}/heartbeat`);

const pathOf = (workbookId: string, sectionId: string) =>
  `/workbooks/${workbookId}/sections/${sectionId}`;

/** One at a time: two sections saved together would undo each other's change to the copy. */
let keeping = Promise.resolve();

export const saveSection = async (
  workbookId: string,
  sectionId: string,
  revision: number,
  { contentMd, maturity, keepBoth }: SectionChange,
): Promise<SavedSection> => {
  const saved = await callApi<SavedSection>('PATCH', pathOf(workbookId, sectionId), {
    revision,
    contentMd,
    maturity,
    keepBoth,
  });
  // The draft is removed once this is done. The copy has to have its text by then.
  keeping = keeping.then(() =>
    changeOnDevice<Workbook>(`/workbooks/${workbookId}`, (workbook) => ({
      ...workbook,
      sections: workbook.sections.map((section) =>
        section.id === sectionId
          ? { ...section, ...saved, contentMd: contentMd ?? section.contentMd }
          : section,
      ),
    })),
  );
  await keeping;
  return saved;
};

export const getVersions = (workbookId: string, sectionId: string) =>
  callApi<{ versions: Version[] }>('GET', `${pathOf(workbookId, sectionId)}/versions`);

export const getVersion = (workbookId: string, sectionId: string, versionId: string) =>
  callApi<Version & { contentMd: string }>(
    'GET',
    `${pathOf(workbookId, sectionId)}/versions/${versionId}`,
  );

/** Under five minutes, a pace says nothing. */
const PACE_FROM_SECONDS = 300;

/** Words an hour, once there is enough to go by. */
export const paceOf = (words: number, activeSeconds: number): number | undefined =>
  activeSeconds < PACE_FROM_SECONDS ? undefined : Math.round(words / (activeSeconds / 3600));
