import { describe, expect, it } from 'vitest';
import { hoursText, whyOf, type Student } from './insight.ts';

const student: Student = {
  id: '1',
  fullName: 'Aline Uwase',
  cohorts: [],
  health: 'on_track',
  reasons: [],
  openRequests: 0,
  waitingForReview: 0,
  toCheck: 0,
  lastWroteAt: null,
  courses: [
    { enrollmentId: '1', code: 'RES 101', title: '', required: 2, verified: 1, milestones: [] },
  ],
};

describe('[FR-ANL-001] why a student is flagged', () => {
  it('is put into words, the worst first', () => {
    const why = whyOf({
      ...student,
      reasons: [
        { kind: 'quiet', days: 15 },
        { kind: 'late', days: 1 },
        { kind: 'old_requests', count: 1 },
      ],
    });
    expect(why).toBe(
      'No writing or evidence for 15 days. Work is 1 day past its deadline. A change was asked for over a week ago.',
    );
  });

  it('is otherwise what is going on', () => {
    expect(whyOf({ ...student, openRequests: 1, waitingForReview: 2 })).toBe('1 change asked for.');
    expect(whyOf({ ...student, waitingForReview: 2 })).toBe('2 pieces waiting for review.');
    expect(whyOf(student)).toBe('Nothing waits.');
  });
});

it('shows hours as somebody would say them', () => {
  expect([hoursText(null), hoursText(2.5), hoursText(14.4)]).toEqual(['None yet', '2.5 h', '14 h']);
});
