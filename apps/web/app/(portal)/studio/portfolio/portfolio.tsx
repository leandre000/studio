'use client';

import { ProgressBar, useToast } from '@studio/ui';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Picture } from '../../../../components/picture.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { pictureOf, slugOf } from '../../../../lib/courses.ts';
import { useWatched } from '../../../../lib/hooks.ts';
import {
  getPortfolio,
  type MyPaper,
  type MyPortfolio,
  type PortfolioCourse,
} from '../../../../lib/publishing.ts';
import { Ready } from './ready.tsx';
import { PaperRow } from './paper-row.tsx';
import { PublicPart } from './public-part.tsx';

const Promote = dynamic(async () => (await import('./promote.tsx')).Promote, {
  loading: () => <Waking error={undefined} />,
});
const PublishDialog = dynamic(async () => (await import('./publish-dialog.tsx')).PublishDialog);

/** The PDF is being made, which takes a moment. */
const isWaiting = ({ papers }: MyPortfolio) => papers.some(({ status }) => status === 'rendering');

const OnTheWay = ({ course }: { course: PortfolioCourse }) => (
  <li className="s-card s-card--flat flex items-center gap-5 p-5">
    <Picture name={pictureOf(course.code)} size={64} />
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <LaterLink
        href={`/studio/courses/${slugOf(course.code)}`}
        className="flex min-h-12 items-center font-bold"
      >
        {course.title}
      </LaterLink>
      <ProgressBar
        label={`${course.title}, required outcomes verified`}
        value={course.verified}
        max={course.required}
        valueText={`${course.verified} of ${course.required}`}
      />
      <p className="s-small s-muted">
        {course.verified} of {course.required} outcomes verified. At {course.required}, it can
        become a paper.
      </p>
    </div>
  </li>
);

export function Portfolio() {
  const { data, error, reload } = useWatched(getPortfolio, isWaiting);
  const toast = useToast();
  const [making, setMaking] = useState<string>();
  const [publishing, setPublishing] = useState<MyPaper>();
  if (!data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const { courses, papers } = data;
  const paperOf = ({ enrollmentId }: PortfolioCourse) =>
    papers.find((paper) => paper.enrollmentId === enrollmentId);
  const course = courses.find(({ enrollmentId }) => enrollmentId === making);
  if (course) {
    return (
      <Promote
        course={course}
        earlier={paperOf(course)}
        onSent={() => {
          setMaking(undefined);
          toast({ kind: 'success', title: 'Your paper is on its way to your course lead' });
          reload();
        }}
        onClose={() => {
          setMaking(undefined);
        }}
      />
    );
  }
  const ready = courses.filter((one) => one.isReady && !paperOf(one));
  const others = courses.filter((one) => !one.isReady && !paperOf(one));
  return (
    <div className="flex max-w-[1240px] flex-col gap-10 px-5 py-6 pb-12 md:px-8">
      <h1 className="s-h1">Portfolio</h1>
      {ready.map((one) => (
        <Ready
          key={one.enrollmentId}
          course={one}
          onPromote={() => {
            setMaking(one.enrollmentId);
          }}
        />
      ))}
      {papers.length > 0 && (
        <section aria-labelledby="papers" className="flex flex-col gap-4">
          <h2 id="papers" className="s-h2">
            Your papers
          </h2>
          <ul className="flex flex-col gap-4">
            {papers.map((paper) => (
              <PaperRow
                key={paper.id}
                paper={paper}
                onChoose={() => {
                  setPublishing(paper);
                }}
                onMakeAgain={() => {
                  setMaking(paper.enrollmentId);
                }}
                onChanged={reload}
              />
            ))}
          </ul>
        </section>
      )}
      {others.length > 0 && (
        <section aria-labelledby="on-the-way" className="flex flex-col gap-4">
          <h2 id="on-the-way" className="s-h2">
            On the way
          </h2>
          <ul className="grid gap-4 lg:grid-cols-2">
            {others.map((one) => (
              <OnTheWay key={one.enrollmentId} course={one} />
            ))}
          </ul>
        </section>
      )}
      {courses.length === 0 && papers.length === 0 ? (
        <div className="s-card s-card--flat flex flex-col items-start gap-3 p-6">
          <Picture name="publishing" />
          <h2 className="s-h3">Your finished work will live here</h2>
          <p>Once you have joined a course, you see here how close it is to becoming a paper.</p>
        </div>
      ) : (
        <PublicPart portfolio={data} onChanged={reload} />
      )}
      {publishing && (
        <PublishDialog
          paper={publishing}
          onPublished={(path) => {
            setPublishing(undefined);
            toast({
              kind: 'success',
              title: path ? 'Your paper is published' : 'Only you can read it now',
            });
            reload();
          }}
          onClose={() => {
            setPublishing(undefined);
          }}
        />
      )}
    </div>
  );
}
