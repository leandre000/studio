'use client';

import { Button } from '@studio/ui';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { usePortalSession } from '../../../components/portal-session.tsx';
import { Waking } from '../../../components/waking.tsx';
import { isQuiet, snooze, wake } from '../../../lib/guide.ts';
import { useLoaded } from '../../../lib/hooks.ts';
import { getDashboard, getEngagement } from '../../../lib/home.ts';
import { Achievements } from './home/achievements.tsx';
import { CourseCard } from './home/course-card.tsx';
import { CourseRow } from './home/course-row.tsx';
import { FirstDay } from './home/first-day.tsx';
import { Hero } from './home/hero.tsx';
import { NextStep } from './home/next-step.tsx';
import { OutcomePath } from './home/outcome-path.tsx';
import { Deadlines, LiveLink, ReadyForPortfolio, Stars } from './home/side.tsx';
import { CourseWords, WritingWeek } from './home/writing-week.tsx';

const PulseCard = dynamic(async () => (await import('./home/pulse-card.tsx')).PulseCard);
const Celebration = dynamic(async () => (await import('./home/celebration.tsx')).Celebration);

/** "Good morning" and "good afternoon", by the reader's own clock. */
const greeting = () => (new Date().getHours() < 12 ? 'Mwaramutse' : 'Mwiriwe');

export function StudentHome() {
  const { session } = usePortalSession();
  const { data, error } = useLoaded(getDashboard, '');
  const { data: engagement } = useLoaded(getEngagement, '');
  const { calmMode } = session.appearance;
  const { fullName, id: userId } = session.user;
  const [rests, setRests] = useState(() => isQuiet(userId));
  if (!data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const { nextAction, courses, current, readyForPortfolio } = data;
  const course = courses.find(({ code }) => code === current?.code);
  if (!current || !course) return <FirstDay fullName={fullName} />;
  return (
    <div className="flex flex-col gap-8 pb-12 md:p-4 md:pl-6">
      <Hero title={`${greeting()}, ${fullName.split(' ', 1)[0] ?? fullName}`}>
        {rests && !calmMode ? (
          <>
            <h2 className="text-2xl leading-8 font-bold">Rest well</h2>
            <p>Your work is safe, and it will be here tomorrow.</p>
            <Button
              variant="ghost"
              onClick={() => {
                wake(userId);
                setRests(false);
              }}
            >
              Show my next step
            </Button>
          </>
        ) : (
          <>
            <NextStep action={nextAction} />
            {nextAction.kind !== 'all_done' && !calmMode && (
              <Button
                variant="ghost"
                onClick={() => {
                  snooze(userId);
                  setRests(true);
                }}
              >
                Tomorrow is fine
              </Button>
            )}
          </>
        )}
      </Hero>
      <div className="flex flex-wrap items-start gap-x-7 gap-y-8 px-5 md:px-0">
        <div className="flex min-w-0 flex-[999_1_min(560px,100%)] flex-col gap-12">
          <CourseCard course={course} current={current} />
          <OutcomePath outcomes={current.outcomes} />
        </div>
        <div className="flex min-w-0 flex-[1_1_min(340px,100%)] flex-col gap-6">
          {calmMode ? (
            <CourseWords words={current.words} />
          ) : (
            <>
              <WritingWeek words={current.words} engagement={engagement} />
              <Stars outcomes={current.outcomes} title={course.title} />
            </>
          )}
          <Deadlines deadlines={current.deadlines} />
          <LiveLink />
          {!calmMode && <PulseCard />}
          <ReadyForPortfolio artifacts={readyForPortfolio} />
        </div>
      </div>
      <CourseRow courses={courses} />
      {!calmMode && engagement && (
        <>
          <Achievements achievements={engagement.achievements} />
          {engagement.moments.length > 0 && (
            <Celebration moments={engagement.moments} courses={courses} fullName={fullName} />
          )}
        </>
      )}
    </div>
  );
}
