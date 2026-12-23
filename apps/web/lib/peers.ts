import type { CourseCode } from '@studio/shared';
import { callApi } from './api.ts';
import type { Evidence } from './evidence.ts';
import type { Message } from './review.ts';

interface PeerDraft {
  id: string;
  title: string;
  courseCode: CourseCode;
  student: string;
  answered: boolean;
}

export interface OpenPeerDraft extends PeerDraft {
  artifact: Evidence;
  messages: Message[];
}

export const getPeerDrafts = () => callApi<{ drafts: PeerDraft[] }>('GET', '/peer-drafts');
export const getPeerDraft = (id: string) => callApi<OpenPeerDraft>('GET', `/peer-drafts/${id}`);

export const givePeerFeedback = (
  id: string,
  feedback: { works: string; change: string; question: string },
): Promise<void> => callApi('POST', `/peer-drafts/${id}/feedback`, feedback);

export const openToClassmates = (artifactId: string, enabled: boolean): Promise<void> =>
  callApi('PATCH', `/artifacts/${artifactId}/peer-review`, { enabled });
