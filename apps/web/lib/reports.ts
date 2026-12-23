import { callApi } from './api.ts';

interface Person {
  id: string;
  fullName: string;
}
export interface Report {
  id: string;
  title: string;
  cohort: string | null;
  startsOn: string;
  endsOn: string;
  createdAt: string;
}
export interface StaffReport extends Report {
  releasedTo: Person[];
}
export interface ReportList {
  reports: StaffReport[];
  funders: Person[];
}
export interface WantedReport {
  title: string;
  cohortId: string | null;
  startsOn: string;
  endsOn: string;
}
export interface Impact {
  since: string | null;
  trainees: number;
  finished: number;
  outcomesVerified: number;
  papersPublished: number;
  papersUsed: number;
  cohorts: { name: string; trainees: number; finished: number }[];
  papers: {
    title: string;
    author: string;
    course: { code: string; title: string };
    publishedAt: string;
    path: string;
  }[];
  portfolios: { name: string; path: string }[];
}

export const getReports = () => callApi<ReportList>('GET', '/reports');
export const makeReport = (wanted: WantedReport) =>
  callApi<{ id: string }>('POST', '/reports', wanted);
export const releaseReport = (id: string, funderId: string, isReleased: boolean) =>
  isReleased
    ? callApi('POST', `/reports/${id}/releases`, { funderId })
    : callApi('DELETE', `/reports/${id}/releases/${funderId}`);

export async function downloadReport(id: string, kind: 'pdf' | 'csv'): Promise<void> {
  const files = await callApi<Record<'pdf' | 'csv', string>>('GET', `/reports/${id}`);
  location.assign(files[kind]);
}

export const getImpact = async () => {
  const [impact, { reports }] = await Promise.all([
    callApi<Impact>('GET', '/impact'),
    callApi<{ reports: Report[] }>('GET', '/reports/released'),
  ]);
  return { impact, reports };
};

const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
/** Such as "1 July 2026 to 30 September 2026". */
export const periodOf = ({ startsOn, endsOn }: Report): string =>
  `${DAY.format(new Date(startsOn))} to ${DAY.format(new Date(endsOn))}`;
