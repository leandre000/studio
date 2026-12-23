import type { CourseCode, Milestone, OutcomeState } from '@studio/shared';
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
}

export const getDashboard = () => callApi<Dashboard>('GET', '/me/dashboard');
export const getEngagement = () => callApi<Engagement>('GET', '/me/engagement');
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
