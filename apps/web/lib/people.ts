import type { COHORT_STAFF_ROLES, CourseCode, Role } from '@studio/shared';
import { callApi } from './api.ts';
import { inKigali } from './courses.ts';

type StaffRole = (typeof COHORT_STAFF_ROLES)[number];

export interface Member {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
  status: 'invited' | 'active' | 'locked' | 'deactivated';
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  cohorts: { id: string; name: string }[];
  courses: { code: CourseCode; cohortId: string }[];
}

export interface StaffPlace {
  id: string;
  role: StaffRole;
}

export interface Cohort {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string | null;
  students: number;
  staff: StaffPlace[];
}

export interface Cohorts {
  cohorts: Cohort[];
  staff: (StaffPlace & { fullName: string })[];
}

export const ROLE_NAMES: Record<Role, string> = {
  student: 'Student',
  reviewer: 'Reviewer',
  course_lead: 'Course lead',
  admin: 'Administrator',
  funder: 'Funder',
};

export const PAGE_SIZE = 25;

/** The first people that match, up to this many. */
export const getPeople = (search: string, limit: number) =>
  callApi<{ users: Member[]; nextCursor: string | null }>(
    'GET',
    `/users?${new URLSearchParams({ limit: String(limit), ...(search && { search }) }).toString()}`,
  );

/** A link that an administrator hands over. It is shown once, and nobody can look it up. */
export interface HandedLink {
  userId: string;
  fullName: string;
  kind: 'invitation' | 'password';
  link: string;
}

export const makeLinks = (who: { userId: string } | { cohortId: string }) =>
  callApi<{ links: HandedLink[] }>('POST', '/users/links', who);

export const getCohorts = () => callApi<Cohorts>('GET', '/cohorts');

const DAY = inKigali({ day: 'numeric', month: 'long', year: 'numeric' });
/** `day` has no time, so it is read as noon, which is the same day in Rwanda. */
export const longDay = (day: string): string => DAY.format(new Date(`${day}T12:00:00Z`));
