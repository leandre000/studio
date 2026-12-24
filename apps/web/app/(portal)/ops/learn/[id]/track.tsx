'use client';

import { Circle, CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { LaterLink } from '../../../../../components/later-link.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { useLoaded } from '../../../../../lib/hooks.ts';
import { completeLesson, getTrack, type Track } from '../../../../../lib/learning.ts';
import { Certificate } from './certificate.tsx';
import { LessonView } from './lesson.tsx';

function LessonList({
  lessons,
  openId,
  onOpen,
}: {
  lessons: Track['lessons'];
  openId: string | undefined;
  onOpen: (id: string) => void;
}) {
  return (
    <nav aria-label="Lessons">
      <ol className="flex flex-col gap-1">
        {lessons.map(({ id, title, minutes, done }, index) => {
          const Icon = done ? CircleCheck : Circle;
          return (
            <li key={id}>
              <button
                type="button"
                className="lesson-row"
                aria-current={id === openId}
                onClick={() => {
                  onOpen(id);
                }}
              >
                <Icon
                  size={22}
                  strokeWidth={1.75}
                  aria-hidden
                  className={`shrink-0 ${done ? 'text-ok' : ''}`}
                />
                <span className="min-w-0 flex-1 break-words">
                  {index + 1}. {title}
                  {done && <span className="sr-only">, finished</span>}
                </span>
                {minutes !== null && (
                  <span className="s-small s-muted shrink-0">{minutes} min</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A track opens at the first lesson that is not finished (FR-SLS-003). */
export function TrackPage({ id }: { id: string }) {
  const [round, setRound] = useState(0);
  const { data: track, error } = useLoaded(getTrack, id, round);
  const [chosen, setChosen] = useState<string>();
  if (!track) return <Waking error={error} />;
  const { lessons } = track;
  const first = lessons.findIndex(({ done }) => !done);
  const at =
    chosen === undefined ? Math.max(first, 0) : lessons.findIndex((one) => one.id === chosen);
  const lesson = lessons[at] ?? lessons[0];
  const next = lessons[at + 1];
  const open = (lessonId: string) => {
    setChosen(lessonId);
    scrollTo({ top: 0 });
  };

  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="flex-[1_1_320px] text-2xl leading-8 font-extrabold break-words">
          {track.title}
        </h1>
        <LaterLink href="/ops/learn" className="s-btn s-btn--ghost">
          All lessons
        </LaterLink>
      </header>
      {first === -1 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-(--disc) p-4">
          <p className="flex-[1_1_280px]" role="status">
            You finished all of it. The lessons stay here, for whenever you want to look again.
          </p>
          <Certificate id={id} title={track.title} />
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(240px,320px)_minmax(0,1fr)] lg:gap-8">
        <LessonList lessons={lessons} openId={lesson?.id} onOpen={open} />
        {lesson && (
          <LessonView
            key={lesson.id}
            trackId={id}
            lesson={lesson}
            hasNext={next !== undefined}
            onAnswered={() => {
              setRound((before) => before + 1);
            }}
            onNext={() => {
              if (next) open(next.id);
            }}
            onComplete={async () => {
              await completeLesson(id, lesson.id);
              setRound((before) => before + 1);
              open(next?.id ?? lesson.id);
            }}
          />
        )}
      </div>
    </div>
  );
}
