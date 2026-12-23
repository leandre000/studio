import type {
  ArtifactStatus,
  CommentKind,
  CommentState,
  CourseCode,
  ReviewAction,
  RubricRow,
  Standing,
} from '@studio/shared';
import { callApi } from './api.ts';
import { inKigali } from './courses.ts';
import type { Evidence, EvidenceVersion } from './evidence.ts';

export interface Message {
  id: string;
  mine: boolean;
  byStudent: boolean;
  author: string | null;
  kind: CommentKind;
  state: CommentState;
  body: string;
  createdAt: string;
}

interface Person {
  id: string;
  fullName: string;
}

export interface QueueItem {
  id: string;
  student: Person;
  title: string;
  status: ArtifactStatus;
  courseCode: CourseCode;
  courseTitle: string;
  module: { id: string; position: number; title: string };
  outcomes: { code: string; title: string }[];
  versionNo: number;
  submittedAt: string;
  answeredAt: string | null;
  standing: Standing;
  minutesLeft: number;
  assignee: Person | null;
}

export interface Queue {
  items: QueueItem[];
  found: number;
  open: { mine: number; all: number };
  weekendsCount: boolean;
}

export interface Review extends QueueItem {
  note: string;
  decidedAt: string | null;
  artifact: Evidence & { mine: boolean; versions: EvidenceVersion[] };
  messages: Message[];
  mayAssign: boolean;
  /** What to look for, in the order of `outcomes`. */
  criteria: { description: string; rubric: RubricRow[] }[];
}

export interface Thread {
  artifactId: string;
  title: string;
  courseCode: CourseCode;
  status: ArtifactStatus;
  /** Something was said that the student has not opened. */
  unread: boolean;
  messages: Message[];
}

export const getQueue = (query: string) => callApi<Queue>('GET', `/review/queue?${query}`);
export const getReview = (id: string) => callApi<Review>('GET', `/review/items/${id}`);
export const getReviewStaff = () =>
  callApi<{ staff: (Person & { openReviews: number })[] }>('GET', '/review/staff');

export const decide = (
  { id, versionNo }: QueueItem,
  action: ReviewAction,
  message: string,
): Promise<void> => callApi('POST', `/review/items/${id}/decision`, { action, message, versionNo });

/** The same for several. The answer says which ones could not be decided, and why. */
export const decideAll = (
  items: readonly QueueItem[],
  action: ReviewAction,
  message: string,
): Promise<{ refused: { id: string; reason: string }[] }> =>
  callApi('POST', '/review/batch', {
    action,
    message,
    items: items.map(({ id, versionNo }) => ({ id, versionNo })),
  });

export const assign = (id: string, assigneeId: string | null): Promise<void> =>
  callApi('POST', `/review/items/${id}/assign`, { assigneeId });

export const sendForReview = (artifactId: string, note: string): Promise<void> =>
  callApi('POST', `/artifacts/${artifactId}/submit`, { note });

export const getFeedback = () => callApi<{ threads: Thread[] }>('GET', '/me/feedback');

export const sendReply = (artifactId: string, body: string): Promise<void> =>
  callApi('POST', '/comments', { artifactId, body });

/** Such as "21 h", "1 h 20 m" or "2 h late". Minutes only matter near the end. */
export function timeLeft(minutes: number): string {
  const all = Math.abs(minutes);
  const hours = Math.floor(all / 60);
  const rest = all % 60;
  const parts = [hours > 0 && `${hours} h`, hours < 5 && (rest > 0 || hours === 0) && `${rest} m`];
  return `${parts.filter(Boolean).join(' ')}${minutes < 0 ? ' late' : ''}`;
}

const MOMENT = inKigali({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** Such as "18 Nov, 18:20". */
export const momentInKigali = (time: string): string => MOMENT.format(new Date(time));

export const firstNameOf = (fullName: string): string => fullName.split(' ', 1)[0] ?? fullName;
