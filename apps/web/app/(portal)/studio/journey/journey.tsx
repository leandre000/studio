'use client';

import { Lock } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { MainLink } from '../../../../components/form-parts.tsx';
import { Picture } from '../../../../components/picture.tsx';
import { Waking } from '../../../../components/waking.tsx';
import {
  countOf,
  getPathway,
  pictureOf,
  slugOf,
  type CourseSummary,
} from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';

/** Where each course sits on the drawn road, which bends at these points. */
const PLACES = [
  ['13%', '74%'],
  ['30%', '57%'],
  ['47%', '71%'],
  ['63%', '50%'],
  ['79%', '64%'],
  ['90%', '36%'],
] as const;

function Stop({ course }: { course: CourseSummary }) {
  return (
    <Link
      href={`/studio/courses/${slugOf(course.code)}`}
      className="stop"
      data-open={course.enrolled || undefined}
    >
      <span className="stop-disc">
        <Picture name={pictureOf(course.code)} size={64} />
        {!course.enrolled && (
          <span className="stop-lock">
            <Lock size={16} strokeWidth={1.75} aria-hidden />
          </span>
        )}
      </span>
      <span className="stop-label">
        <span className="font-extrabold">{course.title}</span>
        <span className="s-small s-muted">
          {course.enrolled ? countOf(course.outcomeCount, 'outcome') : 'Opens later'}
        </span>
      </span>
    </Link>
  );
}

export function Journey() {
  const { data, error } = useLoaded(getPathway, '');
  if (!data) return <Waking error={error} />;
  const current = data.courses.findLast((course) => course.enrolled);
  return (
    <div className="bg-sky relative min-h-dvh overflow-hidden px-5 py-7 md:m-4 md:ml-6 md:min-h-[calc(100dvh-32px)] md:rounded-[28px] md:px-8 xl:min-h-[868px]">
      <svg aria-hidden className="absolute inset-0 h-full w-full">
        <use href="/journey.svg#map" />
      </svg>
      <svg aria-hidden className="absolute inset-0 hidden h-full w-full xl:block">
        <use href="/journey.svg#road" />
      </svg>
      <header className="relative flex flex-wrap items-center justify-between gap-4">
        <h1 className="s-display">Your research journey</h1>
        {current && (
          <MainLink href={`/studio/courses/${slugOf(current.code)}`}>Open {current.code}</MainLink>
        )}
      </header>
      <ol className="relative mt-8 flex flex-col gap-5 xl:pointer-events-none xl:absolute xl:inset-0 xl:mt-0 xl:block">
        {data.courses.map((course, index) => {
          const [x, y] = PLACES[index] ?? PLACES[0];
          return (
            <li
              key={course.code}
              className="stop-place pointer-events-auto"
              style={{ '--x': x, '--y': y } as CSSProperties}
            >
              <Stop course={course} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
