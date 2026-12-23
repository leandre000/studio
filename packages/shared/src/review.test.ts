import { describe, expect, it } from 'vitest';
import { ARTIFACT_STATUSES, type ArtifactStatus } from './evidence.ts';
import {
  limitsAt,
  REVIEW_ACTIONS,
  standingOf,
  statusAfter,
  waitedMs,
  type ReviewAction,
} from './review.ts';
import { DEFAULT_SETTINGS } from './settings.ts';

const HOUR = 3_600_000;
const TARGET = DEFAULT_SETTINGS.review;
/** 16 November 2026 was a Monday. */
const kigali = (day: number, time: string) => Date.parse(`2026-11-${day}T${time}:00+02:00`);

describe('[FR-REV-006] [FR-REV-007] the review clock (TDB 6.7)', () => {
  it.each([
    ['Monday to Tuesday', kigali(16, '10:00'), kigali(17, '09:00'), false, 23, 'at_risk'],
    ['over a weekend', kigali(20, '16:00'), kigali(23, '09:00'), false, 65, 'late'],
    ['over a weekend, paused', kigali(20, '16:00'), kigali(23, '09:00'), true, 17, 'on_time'],
    ['from a Saturday, paused', kigali(21, '12:00'), kigali(23, '08:00'), true, 8, 'on_time'],
    ['within a weekend, paused', kigali(21, '12:00'), kigali(22, '08:00'), true, 0, 'on_time'],
    ['over two weekends, paused', kigali(20, '16:00'), kigali(30, '16:00'), true, 144, 'late'],
    ['19 hours 12 minutes', kigali(16, '10:00'), kigali(17, '05:12'), false, 19.2, 'at_risk'],
    ['a minute less', kigali(16, '10:00'), kigali(17, '05:11'), false, 19.2 - 1 / 60, 'on_time'],
    ['exactly 24 hours', kigali(16, '10:00'), kigali(17, '10:00'), false, 24, 'at_risk'],
  ] as const)('%s', (_name, from, to, pause, hours, standing) => {
    const waited = waitedMs(from, to, pause);
    expect(waited / HOUR).toBeCloseTo(hours, 5);
    expect(standingOf(waited, TARGET)).toBe(standing);
  });

  it.each([
    TARGET,
    { ...TARGET, pauseWeekends: true },
    { targetHours: 48, warnPercent: 50, pauseWeekends: true },
  ])('finds the same work as it marks, with %o', (target) => {
    for (let now = kigali(16, '00:30'); now < kigali(24, '00:00'); now += 5 * HOUR) {
      const limits = limitsAt(now, target);
      for (let sent = now - 6 * 24 * HOUR; sent < now; sent += HOUR) {
        const standing = standingOf(waitedMs(sent, now, target.pauseWeekends), target);
        expect(sent <= limits.atRisk).toBe(standing !== 'on_time');
        expect(sent < limits.late).toBe(standing === 'late');
      }
    }
  });
});

it('[FR-REV-003] allows these steps between statuses, and no others', () => {
  const legal = new Map<string, ArtifactStatus>([
    ['draft submit', 'under_review'],
    ['peer_reviewed submit', 'under_review'],
    ['revision_needed submit', 'under_review'],
    ['under_review verify', 'verified'],
    ['under_review request_revision', 'revision_needed'],
    ['under_review feedback', 'under_review'],
  ]);
  const steps: (ReviewAction | 'submit')[] = ['submit', ...REVIEW_ACTIONS];
  for (const status of ARTIFACT_STATUSES) {
    for (const step of steps) {
      expect(statusAfter(status, step), `${status} ${step}`).toBe(legal.get(`${status} ${step}`));
    }
  }
});
