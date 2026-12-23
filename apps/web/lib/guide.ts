import { countOf, dayInKigali } from './courses.ts';
import type { Dashboard, Engagement } from './home.ts';

/** Something the guide can say (FR-ENG-006), and where to go for it. */
export interface Nudge {
  id: string;
  text: string;
  href: string;
  action: string;
}

/** The most it says by itself in one session. */
const MOST_NUDGES = 2;
const DUE_SOON_MS = 3 * 24 * 60 * 60 * 1000;
/** Close enough to the weekly goal for one short session. */
const NEAR_GOAL_WORDS = 250;

const WRITE = { href: '/studio/workbook', action: 'Open my workbooks' };
const FEEDBACK = { href: '/studio/feedback', action: 'See what to change' };
const EVIDENCE = { href: '/studio/evidence', action: 'Open my evidence' };

/** What there is to say, the most useful first. Fixed rules, no AI. */
export function nudgesFor(
  { nextAction, current }: Dashboard,
  { words, goalWords }: Engagement,
  now = Date.now(),
): Nudge[] {
  if (!current) return [];
  const nudges: Nudge[] = [];
  if (nextAction.kind === 'revise') {
    const text = `One change is waiting: ${nextAction.title}.`;
    nudges.push({ id: `revise:${nextAction.title}`, text, ...FEEDBACK });
  }
  if (nextAction.kind === 'replace_file') {
    const text = `A file needs another try: ${nextAction.title}.`;
    nudges.push({ id: `file:${nextAction.title}`, text, ...EVIDENCE });
  }
  const due = current.deadlines.find(({ dueAt }) => Date.parse(dueAt) - now <= DUE_SOON_MS);
  if (due) {
    const text = `${due.title} is due on ${dayInKigali(due.dueAt)}.`;
    nudges.push({ id: `due:${due.title}`, text, ...WRITE });
  }
  const left = goalWords - words;
  if (words > 0 && left > 0 && left <= NEAR_GOAL_WORDS) {
    const text = `You are ${countOf(left, 'word')} from your goal for this week.`;
    nudges.push({ id: 'goal', text, ...WRITE });
  }
  if (nextAction.kind === 'add_evidence') {
    const { outcomeCode } = nextAction;
    const text = `Outcome ${outcomeCode} has no evidence yet. A photo or a data file will do.`;
    nudges.push({ id: `evidence:${outcomeCode}`, text, ...EVIDENCE });
  }
  return nudges;
}

/** What it says by itself on this page, if anything. */
export const nextNudge = (nudges: Nudge[], said: string[], here: string): Nudge | undefined =>
  said.length >= MOST_NUDGES
    ? undefined
    : nudges.find(({ id, href }) => href !== here && !said.includes(id));

// A browser can refuse to keep anything. The guide works without.
function kept(storage: () => Storage, key: string): string {
  try {
    return storage().getItem(key) ?? '';
  } catch {
    return '';
  }
}
function keep(storage: () => Storage, key: string, value: string) {
  try {
    storage().setItem(key, value);
  } catch {
    // Then it is forgotten.
  }
}
const session = () => sessionStorage;
const device = () => localStorage;

export const saidBefore = (userId: string): string[] =>
  kept(session, `guide-said:${userId}`).split('\n').filter(Boolean);
export const rememberSaid = (userId: string, said: string[]) => {
  keep(session, `guide-said:${userId}`, said.join('\n'));
};

const quietKey = (userId: string) => `guide-quiet-until:${userId}`;
export const isQuiet = (userId: string) => Number(kept(device, quietKey(userId))) > Date.now();
/** "Tomorrow is fine": quiet until midnight, on this device. */
export const snooze = (userId: string) => {
  keep(device, quietKey(userId), String(new Date().setHours(24, 0, 0, 0)));
};
export const wake = (userId: string) => {
  keep(device, quietKey(userId), '');
};
