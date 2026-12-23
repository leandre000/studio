import { describe, expect, it } from 'vitest';
import { streakOf } from './streak.ts';

describe('[FR-ENG-001] the week streak', () => {
  it('counts weeks in a row, and does not hold the current week against anyone', () => {
    expect(streakOf([], '2026-11-16').weeks).toBe(0);
    expect(streakOf(['2026-11-16'], '2026-11-16').weeks).toBe(1);
    expect(streakOf(['2026-11-02', '2026-11-09'], '2026-11-16')).toEqual({
      weeks: 2,
      rested: false,
    });
  });

  it('allows one rest week per term', () => {
    expect(streakOf(['2026-10-26', '2026-11-09'], '2026-11-16')).toEqual({
      weeks: 2,
      rested: true,
    });
    // A second missed week in the same term starts again.
    expect(streakOf(['2026-10-26', '2026-11-09'], '2026-11-23').weeks).toBe(0);
    expect(streakOf(['2026-10-12', '2026-10-26', '2026-11-09'], '2026-11-09').weeks).toBe(1);
  });

  it('gives a new rest week with a new term', () => {
    const written = ['2026-11-30', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-11'];
    expect(streakOf(written, '2027-01-11')).toEqual({ weeks: 5, rested: true });
  });
});
