import type { Steps, StudioSettings } from '@studio/shared';

const DAY_MS = 86_400_000;

export const HEALTHS = ['at_risk', 'needs_conversation', 'on_track'] as const;
export type Health = (typeof HEALTHS)[number];

export interface HealthFacts {
  /** When they last wrote or added evidence, or could have begun to. */
  activeAt: Date;
  /** When each change that is still open was asked for. */
  requestedAt: Date[];
  /** Deadlines of modules where the student still has something to do. */
  dueAt: Date[];
  /** Nothing is left to do on any course. */
  isDone: boolean;
}

/** Why somebody is not on track, in a form the page can put into words. */
export type HealthReason =
  | { kind: 'quiet'; days: number }
  | { kind: 'old_requests'; count: number }
  | { kind: 'late'; days: number };

const daysSince = (time: Date, now: number) => Math.floor((now - time.getTime()) / DAY_MS);

const levelOf = (value: number, steps: Steps): Health => {
  if (value >= steps.atRisk) return 'at_risk';
  return value >= steps.talk ? 'needs_conversation' : 'on_track';
};

/** How a student is doing. Weeks in a row and other engagement never count (FR-ANL-001). */
export function healthOf(
  { activeAt, requestedAt, dueAt, isDone }: HealthFacts,
  now: number,
  rules: StudioSettings['health'],
): { health: Health; reasons: HealthReason[] } {
  if (isDone) return { health: 'on_track', reasons: [] };
  const quiet = daysSince(activeAt, now);
  const count = requestedAt.filter((time) => daysSince(time, now) >= rules.oldRequestDays).length;
  const late = Math.max(0, ...dueAt.map((time) => daysSince(time, now)));
  const found: { level: Health; reason: HealthReason }[] = [
    { level: levelOf(quiet, rules.quietDays), reason: { kind: 'quiet', days: quiet } },
    { level: levelOf(count, rules.oldRequests), reason: { kind: 'old_requests', count } },
    { level: levelOf(late, rules.lateDays), reason: { kind: 'late', days: late } },
  ];
  return {
    health: HEALTHS.find((level) => found.some((one) => one.level === level)) ?? 'on_track',
    // The worst first.
    reasons: HEALTHS.filter((level) => level !== 'on_track').flatMap((level) =>
      found.filter((one) => one.level === level).map(({ reason }) => reason),
    ),
  };
}
