import type { AdoptionKind, CourseCode, PaperStatus, PaperVisibility } from '@studio/shared';
import { callApi } from './api.ts';
import { inKigali } from './courses.ts';

interface Outcome {
  code: string;
  title: string;
}
interface CourseName {
  code: string;
  title: string;
}
export interface StampedEvidence {
  title: string;
  outcomes: Outcome[];
  verifiedBy: string | null;
  verifiedAt: string | null;
  pictureUrl: string | null;
}
/** A paper, exactly as its readers get it. */
export interface PaperView {
  title: string;
  author: string;
  course: CourseName;
  publishedAt: string | null;
  parts: { title: string; sections: { title: string; html: string }[] }[];
  references: { before: string; title: string; after: string; url: string | null }[];
  evidence: StampedEvidence[];
}
export interface PortfolioPage {
  name: string;
  papers: { title: string; course: CourseName; publishedAt: string; path: string }[];
  evidence: StampedEvidence[];
}

export interface PortfolioCourse {
  enrollmentId: string;
  code: CourseCode;
  title: string;
  required: number;
  verified: number;
  isReady: boolean;
  sections: { id: string; module: string; title: string; words: number }[];
  evidence: {
    id: string;
    title: string;
    outcomes: Outcome[];
    pictureUrl: string | null;
    isShown: boolean;
  }[];
}
/** Where RCIL used a paper. */
export interface Adoption {
  id: string;
  kind: AdoptionKind;
  /** The name of the brief or the initiative. */
  title: string;
  adoptedOn: string;
}
export interface MyPaper {
  id: string;
  enrollmentId: string;
  title: string;
  status: PaperStatus;
  changeRequest: string | null;
  approvedBy: string | null;
  visibility: PaperVisibility;
  keepAnonymisedCopy: boolean;
  path: string | null;
  sentAt: string;
  publishedAt: string | null;
  adoptions: Adoption[];
}
export interface MyPortfolio {
  path: string | null;
  courses: PortfolioCourse[];
  papers: MyPaper[];
}
export interface PaperChoice {
  enrollmentId: string;
  title: string;
  sections: string[];
  evidence: string[];
}
export interface StaffPaper {
  id: string;
  title: string;
  author: string;
  course: CourseName;
  cohort: string | null;
  status: PaperStatus;
  visibility: PaperVisibility;
  sentAt: string;
  adoptions: Adoption[];
}

export const getPortfolio = () => callApi<MyPortfolio>('GET', '/me/portfolio');
export const sharePortfolio = () => callApi<{ path: string }>('POST', '/me/portfolio/link');
export const closePortfolio = () => callApi('DELETE', '/me/portfolio/link');
export const showEvidence = (id: string, isShown: boolean) =>
  callApi(isShown ? 'PUT' : 'DELETE', `/me/portfolio/items/${id}`);

export const previewPaper = (choice: PaperChoice) =>
  callApi<PaperView>('POST', '/publications/preview', choice);
export const sendPaper = (choice: PaperChoice) =>
  callApi<{ id: string }>('POST', '/publications', choice);
export const publishPaper = (
  id: string,
  choice: { visibility: PaperVisibility; keepAnonymisedCopy: boolean },
) => callApi<{ path: string | null }>('PATCH', `/publications/${id}/visibility`, choice);

export const getPapers = async (): Promise<StaffPaper[]> =>
  (await callApi<{ papers: StaffPaper[] }>('GET', '/publications')).papers;
export const readPaper = (id: string) => callApi<PaperView>('GET', `/publications/${id}`);
export const approvePaper = (id: string) => callApi('POST', `/publications/${id}/approve`);
export const returnPaper = (id: string, message: string) =>
  callApi('POST', `/publications/${id}/return`, { message });
export const recordAdoption = (paperId: string, adoption: Omit<Adoption, 'id'>) =>
  callApi('POST', `/publications/${paperId}/adoptions`, adoption);
export const removeAdoption = (paperId: string, id: string) =>
  callApi('DELETE', `/publications/${paperId}/adoptions/${id}`);
export const takeBackPaper = (id: string) => callApi('POST', `/publications/${id}/revoke`);

export const ADOPTION_NAMES: Record<AdoptionKind, string> = {
  research_brief: 'Research brief',
  community_initiative: 'Community initiative',
};

/** Such as "Supports Outcomes 1.1, 1.3". */
export const supports = (outcomes: Outcome[]): string =>
  `Supports ${outcomes.length === 1 ? 'Outcome' : 'Outcomes'} ${outcomes.map(({ code }) => code).join(', ')}`;

/** `at` is `/publications/…` for those who are signed in, and `/public/papers/…` for readers. */
export async function downloadPdf(at: string): Promise<void> {
  const { url } = await callApi<{ url: string }>('GET', `${at}/pdf`);
  location.assign(url);
}

const DAY = inKigali({ day: 'numeric', month: 'long', year: 'numeric' });
export const wholeDay = (time: string): string => DAY.format(new Date(time));
const MONTH = inKigali({ month: 'long', year: 'numeric' });
export const monthOf = (time: string): string => MONTH.format(new Date(time));
