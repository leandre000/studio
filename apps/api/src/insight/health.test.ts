import { DEFAULT_SETTINGS } from '@studio/shared';
import { describe, expect, it } from 'vitest';
import { healthOf, type HealthFacts } from './health.ts';

const now = Date.UTC(2027, 2, 1);
const ago = (days: number) => new Date(now - days * 86_400_000);
const check = (facts: Partial<HealthFacts>) =>
  healthOf(
    { activeAt: ago(0), requestedAt: [], dueAt: [], isDone: false, ...facts },
    now,
    DEFAULT_SETTINGS.health,
  );

describe('[FR-ANL-001] how a student is doing', () => {
  it('is on track without a reason', () => {
    expect(check({ activeAt: ago(6), requestedAt: [ago(6)], dueAt: [ago(6), ago(-9)] })).toEqual({
      health: 'on_track',
      reasons: [],
    });
  });

  it('needs a conversation, or is at risk, by each rule on its own', () => {
    const cases: [Partial<HealthFacts>, string, object][] = [
      [{ activeAt: ago(7) }, 'needs_conversation', { kind: 'quiet', days: 7 }],
      [{ activeAt: ago(14) }, 'at_risk', { kind: 'quiet', days: 14 }],
      [{ requestedAt: [ago(8)] }, 'needs_conversation', { kind: 'old_requests', count: 1 }],
      [{ requestedAt: [ago(8), ago(9)] }, 'at_risk', { kind: 'old_requests', count: 2 }],
      [{ dueAt: [ago(13), ago(2)] }, 'needs_conversation', { kind: 'late', days: 13 }],
      [{ dueAt: [ago(15)] }, 'at_risk', { kind: 'late', days: 15 }],
    ];
    for (const [facts, health, reason] of cases) {
      expect(check(facts)).toEqual({ health, reasons: [reason] });
    }
  });

  it('takes the worst, and names it first', () => {
    const { health, reasons } = check({ activeAt: ago(8), dueAt: [ago(20)] });
    expect(health).toBe('at_risk');
    expect(reasons.map(({ kind }) => kind)).toEqual(['late', 'quiet']);
  });

  it('is on track once everything is done, however long ago', () => {
    expect(check({ activeAt: ago(90), isDone: true }).health).toBe('on_track');
  });
});
