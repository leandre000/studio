'use client';

import { Star } from 'lucide-react';
import { Avatar } from '../../../../components/avatar.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { dayInKigali } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getPulse, type Pulse, type Win } from '../../../../lib/pulse.ts';
import { Cheer } from './cheer.tsx';

const NewsCard = ({ win }: { win: Win }) => (
  <li className="pulse-card">
    <span className="pulse-star">
      <Star size={56} strokeWidth={1.75} fill="currentColor" aria-hidden />
    </span>
    <div className="bubble bubble--plain flex w-full flex-col items-start gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={win.firstName} large />
        <p>
          <b className="text-lg">{win.isMine ? 'You' : win.firstName}</b>
          <br />
          <span className="s-small s-muted">
            {win.course}, {dayInKigali(win.verifiedAt)}
          </span>
        </p>
      </div>
      <h2 className="text-2xl leading-8 font-extrabold">{win.outcome}: verified</h2>
      <Cheer win={win} />
    </div>
  </li>
);

function reasonFor({ isOpen, isOn }: Pulse) {
  if (!isOpen) return 'Your course lead has not opened Pulse for your class.';
  if (!isOn) return 'Pulse is off. You can turn it on under You, Comfort.';
  return 'No news in the last 30 days. The next verified outcome shows up here.';
}

/** One piece of good news at a time (FR-ENG-005). The newest is first, and nobody is ranked. */
export function PulseFeed() {
  const { data, error } = useLoaded(getPulse, '');
  if (!data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 px-5 py-6 md:px-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="s-h1">Pulse</h1>
        <LaterLink href="/studio" className="flex min-h-12 min-w-12 items-center font-bold">
          Home
        </LaterLink>
      </header>
      {data.wins.length === 0 ? (
        <div className="s-card flex flex-col items-start gap-2 p-6">
          <p>{reasonFor(data)}</p>
          {data.isOpen && !data.isOn && (
            <LaterLink href="/studio/settings" className="flex min-h-12 items-center font-bold">
              Open settings
            </LaterLink>
          )}
        </div>
      ) : (
        <ul className="pulse-feed">
          {data.wins.map((win) => (
            <NewsCard key={`${win.enrollmentId} ${win.outcomeId}`} win={win} />
          ))}
        </ul>
      )}
    </div>
  );
}
