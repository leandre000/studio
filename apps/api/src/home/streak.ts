const WEEK_MS = 7 * 86_400_000;

export interface Streak {
  /** Weeks in a row with writing. A rest week keeps the row going, but does not add to it. */
  weeks: number;
  /** The rest week of this term has been used. */
  rested: boolean;
}

/** Four months: January, May and September start one. Provisional, as RCIL has not set terms. */
const termOf = (week: Date): string =>
  `${week.getUTCFullYear()}-${Math.floor(week.getUTCMonth() / 4)}`;

/**
 * Follows the weeks from the first one (FR-ENG-001). One missed week per term is a rest.
 * The week going on now can only add: it is not missed before it is over.
 */
export function streakOf(written: readonly string[], currentWeek: string): Streak {
  const weeks = new Set(written);
  const now = Date.parse(currentWeek);
  const restedIn = new Set<string>();
  let count = 0;
  const first = Math.min(...written.map((week) => Date.parse(week)), now);
  for (let time = first; time <= now; time += WEEK_MS) {
    const week = new Date(time);
    if (weeks.has(week.toISOString().slice(0, 10))) count += 1;
    else if (time < now && count > 0) {
      if (restedIn.has(termOf(week))) count = 0;
      else restedIn.add(termOf(week));
    }
  }
  return { weeks: count, rested: restedIn.has(termOf(new Date(now))) };
}
