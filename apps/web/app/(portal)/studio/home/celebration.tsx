import { Button, Moment as MomentScreen } from '@studio/ui';
import confetti from 'canvas-confetti';
import { Check, Star, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { countOf } from '../../../../lib/courses.ts';
import { feelReached } from '../../../../lib/feedback.ts';
import {
  ACHIEVEMENT_TEXTS,
  celebrated,
  MILESTONE_NAMES,
  type HomeCourse,
  type Moment,
} from '../../../../lib/home.ts';
import { StarMap } from './side.tsx';

const COLOURS = ['#58ccff', '#1cb0f6', '#7c3aed', '#22d3ee', '#58cc77', '#facc15'];
const MOST_OTHERS = 3;

const lookUp = <T,>(texts: Record<string, T>, code: string) => texts[code];

function titleOf({ kind, name }: Moment): string {
  switch (kind) {
    case 'course':
      return `${name} is complete`;
    case 'milestone':
      return `${lookUp(MILESTONE_NAMES, name) ?? name}: done`;
    case 'outcome':
      return `${name}: verified`;
    case 'achievement':
      return lookUp(ACHIEVEMENT_TEXTS, name)?.name ?? name;
  }
}

const TEXTS: Record<Moment['kind'], (firstName: string) => string> = {
  course: (name) => `Every star of this course is yours, ${name}. That took real work.`,
  milestone: (name) => `Every outcome in it is verified, ${name}. On to the next one.`,
  outcome: (name) => `That’s real, checked work, ${name}. Another team could build on it.`,
  achievement: (name) => `You earned this one, ${name}.`,
};
const SIGNS = { course: Trophy, milestone: Star, outcome: Check, achievement: Trophy } as const;

/** One screen for everything reached since the last visit, the biggest first (FR-ENG-003). */
export function Celebration({
  moments,
  courses,
  fullName,
}: {
  moments: Moment[];
  courses: HomeCourse[];
  fullName: string;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(feelReached, []);
  useEffect(() => {
    // Off with Reduce effects and Data-saver, and when the device asks for less movement.
    if (!canvas.current || document.documentElement.dataset['effects'] === 'reduced') return;
    const burst = confetti.create(canvas.current, { resize: true, disableForReducedMotion: true });
    void burst({ particleCount: 60, spread: 100, origin: { y: 0.35 }, colors: COLOURS });
    return () => {
      burst.reset();
    };
  }, []);
  const [first, ...others] = moments;
  if (!first || !isOpen) return null;
  const Sign = SIGNS[first.kind];
  const course = courses.find(({ code }) => code === first.course);
  const close = () => {
    setIsOpen(false);
    // If this fails, the same moment shows once more, which does no harm.
    celebrated(moments).catch(() => undefined);
  };
  return (
    <MomentScreen
      title={titleOf(first)}
      text={TEXTS[first.kind](fullName.split(' ', 1)[0] ?? fullName)}
      onClose={close}
      scene={
        <span aria-hidden className="bg-sky fixed inset-0">
          <svg className="absolute inset-x-0 bottom-0 h-[220px] w-full">
            <use href="/scene.svg#river" />
          </svg>
          <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        </span>
      }
      sign={
        <span className="coin coin--big" data-kind={first.kind}>
          <Sign size={68} strokeWidth={3} aria-hidden />
        </span>
      }
      action={
        <Button variant="primary" onClick={close}>
          Back to Home
        </Button>
      }
    >
      {course && (
        <div className="stars w-full">
          <p className="font-bold">{countOf(course.verifiedCount, 'star')} lit</p>
          <StarMap lit={course.verifiedCount} total={course.outcomeCount} />
        </div>
      )}
      {others.length > 0 && (
        <div className="stars w-full text-left">
          <h3 className="s-h3">Also new</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {others.slice(0, MOST_OTHERS).map((moment) => (
              <li key={moment.key}>{titleOf(moment)}</li>
            ))}
            {others.length > MOST_OTHERS && <li>and {others.length - MOST_OTHERS} more</li>}
          </ul>
        </div>
      )}
    </MomentScreen>
  );
}
