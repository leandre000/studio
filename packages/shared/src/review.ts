import type { ArtifactStatus } from './evidence.ts';
import type { StudioSettings } from './settings.ts';

/** What staff can do with evidence that waits for them (FR-REV-003). */
export const REVIEW_ACTIONS = ['verify', 'request_revision', 'feedback'] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export const COMMENT_KINDS = ['comment', 'revision_prompt', 'peer_feedback'] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];

/** How far a request for a change is (FR-FDB-004). */
export const COMMENT_STATES = ['open', 'addressed', 'resolved'] as const;
export type CommentState = (typeof COMMENT_STATES)[number];

/** Every step evidence can take between a student and staff. Any other one is refused. */
const STEPS: Partial<
  Record<ArtifactStatus, Partial<Record<ReviewAction | 'submit', ArtifactStatus>>>
> = {
  draft: { submit: 'under_review' },
  peer_reviewed: { submit: 'under_review' },
  revision_needed: { submit: 'under_review' },
  under_review: {
    verify: 'verified',
    request_revision: 'revision_needed',
    // It still waits for a decision, so it stays in the queue.
    feedback: 'under_review',
  },
};

export const statusAfter = (
  status: ArtifactStatus,
  step: ReviewAction | 'submit',
): ArtifactStatus | undefined => STEPS[status]?.[step];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Rwanda has no summer time. */
const KIGALI = 2 * HOUR;
/** 1 January 1970 was a Thursday, so this is the first Saturday in Rwanda. */
const FIRST_SATURDAY = 2 * DAY - KIGALI;

type Target = StudioSettings['review'];
export const targetMs = ({ targetHours }: Target): number => targetHours * HOUR;
const warnMs = (target: Target) => (targetMs(target) * target.warnPercent) / 100;

export const STANDINGS = ['on_time', 'at_risk', 'late'] as const;
export type Standing = (typeof STANDINGS)[number];

/** Time outside weekends, from a fixed moment. A weekend is Saturday and Sunday in Rwanda. */
function weekdayTime(at: number): number {
  const sinceSaturday = at - FIRST_SATURDAY;
  const weeks = Math.floor(sinceSaturday / (7 * DAY));
  return weeks * 5 * DAY + Math.max(sinceSaturday - weeks * 7 * DAY - 2 * DAY, 0);
}

/** How long somebody has waited. A pause leaves weekends out. */
export const waitedMs = (from: number, to: number, pauseWeekends: boolean): number =>
  pauseWeekends ? weekdayTime(to) - weekdayTime(from) : to - from;

export function standingOf(waited: number, target: Target): Standing {
  if (waited > targetMs(target)) return 'late';
  return waited >= warnMs(target) ? 'at_risk' : 'on_time';
}

/** Work sent at this moment or before has waited at least this long. */
function sentBefore(now: number, waited: number, pauseWeekends: boolean): number {
  if (!pauseWeekends) return now - waited;
  const target = weekdayTime(now) - waited;
  const weeks = Math.floor(target / (5 * DAY));
  return FIRST_SATURDAY + weeks * 7 * DAY + 2 * DAY + (target - weeks * 5 * DAY);
}

/** Up to when work was sent that is now at risk, and that is now late. */
export const limitsAt = (now: number, target: Target) => ({
  atRisk: sentBefore(now, warnMs(target), target.pauseWeekends),
  late: sentBefore(now, targetMs(target), target.pauseWeekends),
});
