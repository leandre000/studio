import type { Maturity } from '@studio/shared';
import { callApi } from './api.ts';

export interface WorkbookSummary {
  id: string;
  title: string;
  courseCode: string;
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
}

export interface Workbook extends WorkbookSummary {
  mine: boolean;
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

export const getWorkbook = (id: string) => callApi<Workbook>('GET', `/workbooks/${id}`);

export const sendHeartbeat = (id: string) => callApi('POST', `/workbooks/${id}/heartbeat`);

const pathOf = (workbookId: string, sectionId: string) =>
  `/workbooks/${workbookId}/sections/${sectionId}`;

export const saveSection = (
  workbookId: string,
  sectionId: string,
  revision: number,
  change: SectionChange,
) => callApi<SavedSection>('PATCH', pathOf(workbookId, sectionId), { revision, ...change });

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
