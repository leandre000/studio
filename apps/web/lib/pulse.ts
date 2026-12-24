import { callApi } from './api.ts';

export interface Win {
  enrollmentId: string;
  outcomeId: string;
  firstName: string;
  course: string;
  outcome: string;
  verifiedAt: string;
  isMine: boolean;
  /** Only for your own. */
  cheers: number | null;
  isCheered: boolean;
}

export interface Pulse {
  isOpen: boolean;
  isOn: boolean;
  wins: Win[];
}

export interface PulseCohort {
  id: string;
  name: string;
  isOpen: boolean;
}

export const getPulse = () => callApi<Pulse>('GET', '/me/pulse');
export const cheer = ({ enrollmentId, outcomeId }: Win, cheers: boolean) =>
  callApi('PUT', '/me/pulse/cheers', { enrollmentId, outcomeId, cheers });
export const getPulseCohorts = () => callApi<{ cohorts: PulseCohort[] }>('GET', '/pulse/cohorts');
export const openPulse = (cohortId: string, isOpen: boolean) =>
  callApi('PUT', `/cohorts/${cohortId}/pulse`, { isOpen });

export const PULSE_HINT =
  'Your class sees your first name and which outcomes you get verified from now on. Never your evidence, and nobody is ranked.';
