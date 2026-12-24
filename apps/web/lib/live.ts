import type {
  CourseCode,
  ExerciseProgress,
  FileType,
  LiveMode,
  LiveScreen,
  LiveStatus,
} from '@studio/shared';
import { ApiError, callApi } from './api.ts';
import { inKigali } from './courses.ts';

export interface LiveSession {
  id: string;
  title: string;
  /** Null when the session is for staff. */
  classOf: { courseCode: CourseCode; moduleTitle: string; cohortName: string } | null;
  hostName: string;
  /** Whether this person can open the host console. */
  canRun: boolean;
  mode: LiveMode;
  status: LiveStatus;
  startsAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

export interface LiveFile {
  id: string;
  title: string;
  fileType: FileType;
}

interface LiveSlides {
  id: string;
  title: string;
  page: number;
}

export interface Exercise {
  id: string;
  title: string;
  prompt: string;
  file: LiveFile | null;
  wordTarget: number | null;
  minutes: number | null;
  openedAt: string | null;
  closedAt: string | null;
}

export type ProgressCounts = Record<ExerciseProgress, number>;

export interface Participant {
  userId: string;
  fullName: string;
  number: number;
  joinedAt: string;
  here: boolean;
  sharing: boolean;
  showsName: boolean;
  progress: ExerciseProgress | null;
}

export interface LiveConsole {
  session: LiveSession;
  screen: LiveScreen;
  spotlightUserId: string | null;
  slides: LiveSlides | null;
  files: LiveFile[];
  exercises: (Exercise & { counts: ProgressCounts })[];
  /** Null when the session is for staff. */
  expected: number | null;
  participants: Participant[];
  codes: { id: string; createdAt: string; opened: boolean }[];
}

export interface LiveView {
  session: LiveSession;
  me: { number: number; sharing: boolean; showsName: boolean; shown: boolean } | null;
  slides: LiveSlides | null;
  files: LiveFile[];
  exercise:
    (Exercise & { done: boolean; answer: { workbookId: string; sectionId: string } | null }) | null;
}

export interface Projection {
  title: string;
  status: LiveStatus;
  show: LiveScreen;
  spotlight: {
    number: number;
    firstName: string | null;
    contentMd: string | null;
    updatedAt: string | null;
  } | null;
  slides: { id: string; page: number } | null;
  exercise: { title: string; prompt: string; counts: ProgressCounts } | null;
}

export interface LiveChoices {
  /** Files of the lessons for staff. */
  staffFiles: (LiveFile & { track: string })[];
  cohorts: {
    id: string;
    name: string;
    modules: { id: string; title: string; position: number; courseCode: CourseCode }[];
  }[];
}

export interface SessionPlan {
  title: string;
  /** Null for a session that is for staff. */
  for: { cohortId: string; moduleId: string } | null;
  startsAt: string;
  mode: LiveMode;
  resourceIds: string[];
}

export type ScreenChoice =
  | { show: 'blank' | 'summary' }
  | { show: 'spotlight'; userId: string }
  | { show: 'slides'; resourceId: string; page: number };

export type NewExercise = Pick<Exercise, 'title' | 'prompt' | 'wordTarget' | 'minutes'> & {
  resourceId: string | null;
};

const of = (id: string, rest = '') => `/live/sessions/${id}${rest}`;

export const STAFF_ONLY = 'Staff only';
export const audienceOf = ({ classOf }: LiveSession): string => classOf?.cohortName ?? STAFF_ONLY;

export const getLiveSessions = () => callApi<{ sessions: LiveSession[] }>('GET', '/live/sessions');
export const getLiveChoices = () => callApi<LiveChoices>('GET', '/live/choices');
export const planSession = (plan: SessionPlan) =>
  callApi<{ id: string }>('POST', '/live/sessions', plan);
export const changeSession = (
  id: string,
  change: Partial<Pick<SessionPlan, 'title' | 'startsAt' | 'resourceIds'>> & { cancelled?: true },
) => callApi('PATCH', of(id), change);
export const startSession = (id: string) => callApi('POST', of(id, '/start'));
export const endSession = (id: string) => callApi('POST', of(id, '/end'));
export const setMode = (id: string, mode: LiveMode) => callApi('POST', of(id, '/mode'), { mode });
export const showOnScreen = (id: string, choice: ScreenChoice) =>
  callApi('POST', of(id, '/screen'), choice);
export const getConsole = (id: string) => callApi<LiveConsole>('GET', of(id, '/console'));
export const addExercise = (id: string, exercise: NewExercise) =>
  callApi<{ id: string }>('POST', of(id, '/exercises'), exercise);
export const openExercise = (exerciseId: string, open: boolean) =>
  callApi('PATCH', `/live/exercises/${exerciseId}`, { open });
export const newCode = (id: string) =>
  callApi<{ id: string; code: string }>('POST', of(id, '/projection-token'));
export const revokeCode = (codeId: string) =>
  callApi('DELETE', `/live/projection-tokens/${codeId}`);

export const getLiveView = (id: string) => callApi<LiveView>('GET', of(id));
export const joinSession = (id: string) => callApi('POST', of(id, '/join'));
export const leaveSession = (id: string) => callApi('POST', of(id, '/leave'));
export const startSharing = (id: string, showName: boolean) =>
  callApi('POST', of(id, '/share'), { showName });
export const stopSharing = (id: string) => callApi('DELETE', of(id, '/share'));
export const sendState = (id: string, contentMd: string) =>
  callApi('PUT', of(id, '/state'), { contentMd });
export const startAnswer = (exerciseId: string) =>
  callApi<{ workbookId: string; sectionId: string }>(
    'POST',
    `/live/exercises/${exerciseId}/answer`,
  );
export const setDone = (exerciseId: string, done: boolean) =>
  callApi('PUT', `/live/exercises/${exerciseId}/done`, { done });

/** What opened the class screen on this computer, until its tab is closed. */
const SCREEN = 'class-screen';

export async function openScreen(code: string): Promise<string> {
  const opened = await callApi<{ sessionId: string; token: string }>('POST', '/live/projection', {
    code,
  });
  sessionStorage.setItem(SCREEN, JSON.stringify(opened));
  return opened.sessionId;
}

function tokenFor(sessionId: string): string | undefined {
  const kept = sessionStorage.getItem(SCREEN);
  if (!kept) return undefined;
  const opened = JSON.parse(kept) as { sessionId: string; token: string };
  return opened.sessionId === sessionId ? opened.token : undefined;
}

const withToken = <T>(path: string, token: string) =>
  callApi<T>('GET', path, undefined, { 'X-Projection-Token': token });

/** With the code that was typed on this computer, or else as the host who is signed in. */
export function getProjection(sessionId: string): Promise<Projection> {
  const token = tokenFor(sessionId);
  return token === undefined
    ? callApi<Projection>('GET', of(sessionId, '/projection'))
    : withToken<Projection>('/live/projection', token);
}

export async function linkToSlides(sessionId: string, resourceId: string): Promise<string> {
  const token = tokenFor(sessionId);
  const { url } =
    token === undefined
      ? await callApi<{ url: string }>('GET', `/resources/${resourceId}/download-url?show=true`)
      : await withToken<{ url: string }>('/live/projection/slides', token);
  return url;
}

/** Access that has ended, and not just a bad connection. */
export const isOver = (error: ApiError | undefined): boolean =>
  error !== undefined &&
  ['NOT_FOUND', 'FORBIDDEN', 'AUTH_REQUIRED', 'AUTH_MFA_REQUIRED', 'FEATURE_DISABLED'].includes(
    error.code,
  );

const WHEN = inKigali({ day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const whenInKigali = (time: string): string =>
  WHEN.format(new Date(time)).replace(' at ', ', ');

/** What a `datetime-local` field holds. Rwanda is two hours ahead all year. */
export const toField = (time: Date): string =>
  new Date(time.getTime() + 2 * 3_600_000).toISOString().slice(0, 16);
export const fromField = (value: string): string => new Date(`${value}:00+02:00`).toISOString();

export const MODE_NAMES: Record<LiveMode, string> = {
  learning: 'Learning',
  presentation: 'Presentation',
};
export const PROGRESS_NAMES: Record<ExerciseProgress, string> = {
  not_started: 'Not started',
  writing: 'Writing',
  done: 'Done',
};
