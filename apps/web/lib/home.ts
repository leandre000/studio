import type { Achievement, CourseCode, Milestone, MomentKind, OutcomeState } from '@studio/shared';
import { callApi } from './api.ts';

export type NextAction =
  | { kind: 'wait_for_course' | 'all_done' }
  | { kind: 'revise'; title: string; outcomeCode: string | null }
  | { kind: 'replace_file'; title: string }
  | {
      kind: 'write';
      moduleId: string;
      title: string;
      wordsLeft: number | null;
      dueAt: string | null;
      started: boolean;
    }
  | { kind: 'add_evidence'; outcomeCode: string; title: string };

export interface HomeCourse {
  code: CourseCode;
  title: string;
  position: number;
  state: 'later' | 'joined' | 'current' | 'complete';
  outcomeCount: number;
  verifiedCount: number;
}

export interface HomeOutcome {
  id: string;
  code: string;
  title: string;
  state: OutcomeState;
}

export interface CurrentCourse {
  code: CourseCode;
  outcomes: HomeOutcome[];
  milestones: { name: Milestone; verified: number; required: number }[];
  milestone: Milestone | null;
  deadlines: { title: string; dueAt: string }[];
  revisions: { id: string; title: string }[];
  words: { written: number; target: number; activeSeconds: number };
}

export interface Dashboard {
  nextAction: NextAction;
  courses: HomeCourse[];
  current: CurrentCourse | null;
  readyForPortfolio: { id: string; title: string }[];
}

export interface Engagement {
  words: number;
  goalWords: number;
  streakWeeks: number;
  rested: boolean;
  achievements: { code: Achievement; earnedAt: string | null }[];
  moments: Moment[];
}

export interface Moment {
  key: string;
  kind: MomentKind;
  /** A title, or the code of a milestone or an achievement. */
  name: string;
  course: CourseCode | null;
}

export const getDashboard = () => callApi<Dashboard>('GET', '/me/dashboard');
export const getEngagement = () => callApi<Engagement>('GET', '/me/engagement');
export const celebrated = (moments: Moment[]) =>
  callApi('POST', '/me/celebrations', { moments: moments.map(({ key }) => key) });
export const setWeeklyGoal = (weeklyGoalWords: number) =>
  callApi('PATCH', '/me', { weeklyGoalWords });

export const MILESTONE_NAMES: Record<Milestone, string> = {
  literature_review: 'Literature review',
  methodology: 'Methodology',
  data_protocols: 'Data protocols',
  analysis_plan: 'Analysis plan',
  evidence_synthesis: 'Evidence synthesis',
  staff_verification: 'Staff verification',
};

export const ACHIEVEMENT_TEXTS: Record<Achievement, { name: string; how: string }> = {
  first_500_words: { name: 'First 500 words', how: 'Write 500 words in your workbooks' },
  first_verified_outcome: { name: 'First star', how: 'Get your first outcome verified' },
  field_photographer: { name: 'Field Photographer', how: 'Add ten photos from the field' },
  data_wrangler: { name: 'Data Wrangler', how: 'Get a table (CSV) verified' },
  revision_champion: { name: 'Revision Champion', how: 'Finish five rounds of changes' },
  course_complete: { name: 'Course Complete', how: 'Get a whole course verified' },
  first_publication: { name: 'First Publication', how: 'Publish your first paper' },
};
