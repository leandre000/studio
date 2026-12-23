import { describe, expect, it } from 'vitest';
import { nextNudge, nudgesFor } from './guide.ts';
import type { CurrentCourse, Dashboard } from './home.ts';

const NOW = Date.parse('2026-12-23T08:00:00Z');
const course: CurrentCourse = {
  code: 'RES 202',
  outcomes: [],
  milestones: [],
  milestone: null,
  deadlines: [],
  revisions: [],
  words: { written: 0, target: 0, activeSeconds: 0 },
};
const dueAt = (time: string) => ({
  current: { ...course, deadlines: [{ title: 'Methodology', dueAt: time }] },
});
const texts = (parts: Partial<Dashboard>, words = 0) =>
  nudgesFor(
    {
      nextAction: { kind: 'all_done' },
      courses: [],
      current: course,
      readyForPortfolio: [],
      ...parts,
    },
    { words, goalWords: 1000, streakWeeks: 0, rested: false, achievements: [], moments: [] },
    NOW,
  ).map(({ text }) => text);

describe('[FR-ENG-006] what the guide says', () => {
  it('has nothing to say when nothing waits, or before the first course', () => {
    expect(texts({})).toEqual([]);
    expect(texts({ current: null }, 900)).toEqual([]);
  });

  it('puts a requested change before a deadline, and that before the weekly goal', () => {
    const nextAction = { kind: 'revise', title: 'Quadrat photos', outcomeCode: '1.2' } as const;
    expect(texts({ nextAction, ...dueAt('2026-12-25T08:00:00Z') }, 860)).toEqual([
      'One change is waiting: Quadrat photos.',
      expect.stringMatching(/^Methodology is due on /),
      'You are 140 words from your goal for this week.',
    ]);
  });

  it('is quiet about what is far away, and about a goal that is reached', () => {
    expect(texts(dueAt('2026-12-30T08:00:00Z'), 700)).toEqual([]);
    expect(texts({}, 1000)).toEqual([]);
  });

  it('says at most two things in a session, each once, and nothing about the open page', () => {
    const nudge = (id: string, href: string) => ({ id, href, text: id, action: 'Go' });
    const all = [nudge('a', '/studio/evidence'), nudge('b', '/x'), nudge('c', '/x')];
    expect(nextNudge(all, [], '/studio/evidence')?.id).toBe('b');
    expect(nextNudge(all, ['a'], '/studio/journey')?.id).toBe('b');
    expect(nextNudge(all, ['a', 'b'], '/studio/journey')).toBeUndefined();
  });
});
