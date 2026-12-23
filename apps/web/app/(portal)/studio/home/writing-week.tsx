import { Button, GlassCard, ProgressRing } from '@studio/ui';
import { Check } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { countOf } from '../../../../lib/courses.ts';
import type { CurrentCourse, Engagement } from '../../../../lib/home.ts';
import { paceOf } from '../../../../lib/workbook.ts';

const GoalDialog = dynamic(async () => (await import('./goal-dialog.tsx')).GoalDialog);

/** More dots than this would not fit in one row. */
const MOST_DOTS = 8;

const streakText = (weeks: number, rested: boolean): string => {
  if (weeks === 0) return 'Write for ten minutes to start a row of weeks.';
  const row = weeks === 1 ? 'Your first week.' : `${weeks} weeks in a row.`;
  return rested ? `${row} You used this term’s rest week.` : `${row} Rest when you need to.`;
};

const wordsText = ({ written, target, activeSeconds }: CurrentCourse['words']): string => {
  const pace = paceOf(written, activeSeconds);
  const words =
    target > 0
      ? `${written.toLocaleString('en-GB')} of ${countOf(target, 'word')} in this course`
      : `${countOf(written, 'word')} in this course`;
  return pace === undefined ? words : `${words}, at ${countOf(pace, 'word')} an hour`;
};

/** The words of the whole course (FR-STU-004), which stay in Calm mode. */
export function CourseWords({ words }: { words: CurrentCourse['words'] }) {
  return (
    <GlassCard className="p-5">
      <h2 className="s-h3">Your writing</h2>
      <p className="mt-2">{wordsText(words)}</p>
    </GlassCard>
  );
}

/** The weekly ring and the weeks in a row (FR-ENG-001). */
export function WritingWeek({
  words,
  engagement: data,
}: {
  words: CurrentCourse['words'];
  engagement: Engagement | undefined;
}) {
  const [goalSetTo, setGoalSetTo] = useState<number>();
  const [isOpen, setIsOpen] = useState(false);
  const goal = goalSetTo ?? data?.goalWords ?? 0;
  const left = Math.max(0, goal - (data?.words ?? 0));
  return (
    <GlassCard className="p-5">
      <h2 className="sr-only">Your writing</h2>
      {/* Keeps its height while it loads, so nothing below it jumps. */}
      <div className="flex min-h-[226px] flex-col gap-4">
        {data && (
          <>
            <div className="flex items-center gap-5">
              <ProgressRing
                size={128}
                label="Words this week"
                value={data.words}
                max={goal}
                valueText={`${data.words} of ${countOf(goal, 'word')}`}
              >
                <span className="flex flex-col items-center tabular-nums">
                  <span className="text-2xl leading-7 font-extrabold">
                    {data.words.toLocaleString('en-GB')}
                  </span>
                  <span className="s-small s-muted font-normal">
                    of {goal.toLocaleString('en-GB')}
                  </span>
                </span>
              </ProgressRing>
              <div className="flex flex-col items-start">
                <p className="s-h3">
                  {left > 0 ? `${countOf(left, 'word')} to go` : 'Goal reached'}
                </p>
                <p className="s-small s-muted">Your goal for this week</p>
                <Button
                  variant="ghost"
                  className="-ml-4"
                  onClick={() => {
                    setIsOpen(true);
                  }}
                >
                  Change it
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex gap-1.5" aria-hidden>
                {Array.from({ length: Math.min(data.streakWeeks, MOST_DOTS) }, (_, index) => (
                  <span key={index} className="week-dot" data-done>
                    <Check size={14} strokeWidth={3} />
                  </span>
                ))}
                <span className="week-dot" />
              </div>
              <p className="s-small">{streakText(data.streakWeeks, data.rested)}</p>
            </div>
          </>
        )}
      </div>
      <p className="border-line s-small mt-4 border-t pt-4">{wordsText(words)}</p>
      {isOpen && (
        <GoalDialog
          goal={goal}
          onClose={() => {
            setIsOpen(false);
          }}
          onSaved={setGoalSetTo}
        />
      )}
    </GlassCard>
  );
}
