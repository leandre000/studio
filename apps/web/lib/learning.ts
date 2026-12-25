import type { ReviewAction, Scanning, TrackContent, TrackLesson } from '@studio/shared';
import { callApi } from './api.ts';
import type { Resource } from './resources.ts';
import { saveFile } from './save-file.ts';

export interface TrackCard {
  id: string;
  title: string;
  summary: string;
  skills: string[];
  mandatory: boolean;
  lessons: number;
  done: number;
}

export type TrackFile = Pick<
  Resource,
  'id' | 'title' | 'kind' | 'fileType' | 'size' | 'state' | 'rejectedReason'
>;

interface Answer {
  chosen: number;
  correct: boolean;
  explanation: string;
}

export interface Question {
  id: string;
  question: string;
  options: string[];
  /** What this person chose last. */
  answer: Answer | null;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number | null;
  body: string;
  done: boolean;
  files: TrackFile[];
  questions: Question[];
}

export interface Track {
  id: string;
  title: string;
  mandatory: boolean;
  lessons: Lesson[];
}

export interface AuthoredTrack {
  id: string;
  title: string;
  versions: {
    id: string;
    versionNo: number;
    status: 'draft' | 'published' | 'retired';
    lessons: number;
    publishedAt: string | null;
  }[];
}

export interface TrackVersion {
  id: string;
  trackId: string;
  versionNo: number;
  status: 'draft' | 'published' | 'retired';
  revision: number;
  content: TrackContent;
  uploadsOpen: boolean;
  scanning: Scanning;
  maxMegabytes: number;
  files: TrackFile[];
}

export const getTracks = () => callApi<{ tracks: TrackCard[] }>('GET', '/learning/tracks');
export const getTrack = (id: string) => callApi<Track>('GET', `/learning/tracks/${id}`);
export const completeLesson = (trackId: string, lessonId: string) =>
  callApi('POST', `/learning/tracks/${trackId}/lessons/${lessonId}/complete`);
export async function downloadCertificate(trackId: string, title: string): Promise<void> {
  const { pdf } = await callApi<{ pdf: string }>('GET', `/learning/tracks/${trackId}/certificate`);
  const bytes = Uint8Array.from(atob(pdf), (letter) => letter.charCodeAt(0));
  saveFile(`Certificate, ${title}.pdf`, new Blob([bytes], { type: 'application/pdf' }));
}
export const answerQuestion = (trackId: string, questionId: string, chosen: number) =>
  callApi('POST', `/learning/tracks/${trackId}/questions/${questionId}/attempt`, { chosen });

export const getCompletion = () =>
  callApi<{
    tracks: { id: string; title: string }[];
    people: { id: string; fullName: string; done: string[] }[];
  }>('GET', '/learning/completion');

export const getAuthored = () => callApi<{ tracks: AuthoredTrack[] }>('GET', '/learning/authoring');
export const startTrack = () => callApi<{ id: string }>('POST', '/learning/tracks');
export const startTrackDraft = (trackId: string) =>
  callApi<{ id: string }>('POST', `/learning/tracks/${trackId}/draft`);
export const retireTrack = (trackId: string) =>
  callApi('POST', `/learning/tracks/${trackId}/retire`);
export const getTrackVersion = (id: string) =>
  callApi<TrackVersion>('GET', `/learning/versions/${id}`);
export const saveTrack = (id: string, revision: number, content: TrackContent) =>
  callApi<{ revision: number }>('PUT', `/learning/versions/${id}`, { revision, content });
export const publishTrack = (id: string, revision: number) =>
  callApi('POST', `/learning/versions/${id}/publish`, { revision });
export const discardTrack = (id: string) => callApi('DELETE', `/learning/versions/${id}`);

export const newLesson = (): TrackLesson => ({
  id: crypto.randomUUID(),
  title: '',
  minutes: null,
  body: '',
  files: [],
  questions: [],
});

/** What a made-up piece of work needs, and why. */
export interface Expected {
  needs: Exclude<ReviewAction, 'feedback'>;
  because: string;
}

/** A word about a decision in the practice queue. It is a hint and not a mark. */
export function hintFor({ needs, because }: Expected, action: ReviewAction): string {
  if (action === needs) return `We would do the same. ${because}`;
  if (action === 'feedback') return `The student can read it, and the work still waits. ${because}`;
  return needs === 'verify'
    ? `We would have verified it. ${because}`
    : `We would have asked for a change. ${because}`;
}
