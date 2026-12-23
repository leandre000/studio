'use client';

import type { CourseCode, RubricRow } from '@studio/shared';
import { Button, GlassCard } from '@studio/ui';
import { ChevronDown, Globe } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormError } from '../../../../../components/form-parts.tsx';
import { Picture } from '../../../../../components/picture.tsx';
import { OpenResource } from '../../../../../components/teaching-file.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import {
  countOf,
  getCourse,
  inKigali,
  pictureOf,
  slugOf,
  type CourseDetail,
  type Module,
} from '../../../../../lib/courses.ts';
import { useAction, useLoaded } from '../../../../../lib/hooks.ts';
import { aboutFile, getResources, placeOf, type Resource } from '../../../../../lib/resources.ts';
import { openWorkbook } from '../../../../../lib/workbook.ts';

const DAY = inKigali({ day: 'numeric' });
const MONTH = inKigali({ month: 'short' });

/** Opens the student's workbook for a module. The first time, this makes it. */
function WriteButton({ module }: { module: Module }) {
  const router = useRouter();
  const { pending, error, run } = useAction(async () => {
    const { id } = await openWorkbook(module.id);
    router.push(`/studio/workbook/${id}`);
  });
  return (
    <div className="mt-4 flex flex-col gap-2">
      <Button loading={pending} aria-label={`Write: ${module.title}`} onClick={run}>
        Write
      </Button>
      <FormError>{error?.message}</FormError>
    </div>
  );
}

/** Slides, handouts and data from the teachers (FR-EVD-012). */
function ToReadAndUse({ files }: { files: Resource[] }) {
  if (files.length === 0) return null;
  return (
    <section className="mt-4 flex flex-col gap-2">
      <h3 className="font-bold">To read and use</h3>
      <ul className="flex flex-col gap-2">
        {files.map((file) => (
          <li
            key={file.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-(--disc) p-4"
          >
            <span className="flex min-w-0 flex-1 basis-[180px] flex-col">
              <span className="font-bold break-words">{file.title}</span>
              <span className="s-small s-muted">{aboutFile(file)}</span>
            </span>
            <OpenResource resource={file} about={placeOf(file)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What reviewers look for, before the work is sent. */
function RubricFor({ title, rows }: { title: string; rows: RubricRow[] }) {
  if (rows.length === 0) return null;
  return (
    <details>
      <summary className="text-link flex min-h-12 cursor-pointer items-center">
        What reviewers look for<span className="sr-only"> in {title}</span>
      </summary>
      <ul className="flex flex-col gap-3 pb-3">
        {rows.map(({ criterion, notYet, meets, further }, index) => (
          <li key={index} className="flex flex-col gap-1 rounded-2xl bg-(--disc) p-4">
            <span className="font-bold">{criterion}</span>
            {notYet && <span>Not yet: {notYet}</span>}
            {meets && <span>Meets it: {meets}</span>}
            {further && <span>Goes further: {further}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function ModuleCard({
  module,
  files,
  canWrite,
}: {
  module: Module;
  files: Resource[];
  canWrite: boolean;
}) {
  return (
    <details open className="s-card s-card--flat group p-5">
      <summary className="flex min-h-[72px] cursor-pointer list-none items-center gap-4">
        <span className="flex flex-1 flex-col">
          <span className="s-small s-muted">Module {module.position}</span>
          <h2 className="s-h3">{module.title}</h2>
          <span className="s-small">
            {countOf(module.outcomes.length, 'outcome')}
            {module.wordTarget !== null && `, ${countOf(module.wordTarget, 'word')} to write`}
          </span>
        </span>
        <ChevronDown
          size={24}
          strokeWidth={1.75}
          aria-hidden
          className="shrink-0 -rotate-90 group-open:rotate-0"
        />
      </summary>
      {module.realWorldLens && (
        <div className="mt-3 flex flex-col items-start gap-2 rounded-2xl bg-(--disc) p-4">
          <span className="s-badge">
            <Globe size={16} strokeWidth={1.75} aria-hidden />
            Real-World Lens
          </span>
          <p>{module.realWorldLens}</p>
        </div>
      )}
      <ul className="mt-3 flex flex-col gap-1">
        {module.outcomes.map((outcome) => (
          <li key={outcome.id} className="flex min-h-14 flex-col justify-center py-1">
            <span className="font-bold">{outcome.title}</span>
            <span className="s-small s-muted">
              Outcome {outcome.code}
              {!outcome.required && ', optional'}
            </span>
            {outcome.description && <span>{outcome.description}</span>}
            <RubricFor title={outcome.title} rows={outcome.rubric} />
          </li>
        ))}
      </ul>
      <ToReadAndUse files={files} />
      {canWrite && <WriteButton module={module} />}
    </details>
  );
}

function ComingUp({ modules }: { modules: Module[] }) {
  const due = modules.flatMap(({ id, title, position, dueAt }) =>
    dueAt ? [{ id, title, position, dueAt, date: new Date(dueAt) }] : [],
  );
  if (due.length === 0) return null;
  return (
    <GlassCard as="section" className="flex flex-col gap-4 p-5" aria-labelledby="coming-up">
      <h2 id="coming-up" className="s-h3">
        Deadlines
      </h2>
      <ul className="flex flex-col gap-4">
        {due.map(({ id, title, position, dueAt, date }) => (
          <li key={id} className="flex items-center gap-4">
            <time
              dateTime={dueAt}
              className="flex w-[60px] shrink-0 flex-col items-center rounded-2xl bg-(--disc) py-2"
            >
              <span className="text-[22px] leading-6 font-extrabold">{DAY.format(date)}</span>{' '}
              <span className="s-small">{MONTH.format(date)}</span>
            </time>
            <span className="flex flex-col">
              <span className="font-bold">{title}</span>
              <span className="s-small s-muted">Module {position}</span>
            </span>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

function Before({ courses }: { courses: CourseDetail['prerequisites'] }) {
  if (courses.length === 0) return null;
  return (
    <GlassCard as="section" className="flex flex-col gap-2 p-5" aria-labelledby="before">
      <h2 id="before" className="s-h3">
        Finish these first
      </h2>
      <ul>
        {courses.map(({ code, title }) => (
          <li key={code}>
            <Link
              href={`/studio/courses/${slugOf(code)}`}
              className="text-link flex min-h-12 items-center"
            >
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

export function Course({ code }: { code: CourseCode }) {
  const { data: course, error } = useLoaded(getCourse, code);
  // The page works without them, so it does not wait.
  const { data: shared } = useLoaded(getResources, code);
  if (!course) return <Waking error={error} />;
  return <CourseView course={course} files={shared?.resources ?? []} canWrite={course.enrolled} />;
}

/** The page itself, which the course builder also shows before a version is published. */
export function CourseView({
  course,
  files,
  canWrite,
}: {
  course: CourseDetail;
  files: Resource[];
  canWrite: boolean;
}) {
  return (
    <div className="flex flex-col gap-7 p-4 pb-12 md:pl-6">
      <section className="flex flex-wrap items-center justify-between gap-6 rounded-[28px] bg-[#6d33d4] p-6 text-white shadow-[0_6px_0_#4a1d96] md:p-9">
        <div className="flex min-w-0 flex-1 basis-[300px] flex-col gap-3">
          <p className="font-bold">
            {course.code}, course {course.position} of 6
          </p>
          <h1 className="s-display">{course.title}</h1>
          <p>
            {course.enrolled
              ? `${countOf(course.modules.length, 'module')}, ${countOf(course.outcomeCount, 'outcome')}.`
              : 'This course opens later. You can already look around.'}
          </p>
        </div>
        <span className="hidden size-[200px] shrink-0 place-items-center rounded-full bg-[#4a1d96] sm:grid">
          <Picture name={pictureOf(course.code)} size={130} />
        </span>
      </section>
      <div className="flex flex-wrap items-start gap-7">
        <div className="flex min-w-0 flex-[999_1_min(480px,100%)] flex-col gap-5">
          {course.modules.map((module) => (
            <ModuleCard
              key={module.id}
              module={module}
              files={files.filter(({ moduleId }) => moduleId === module.id)}
              canWrite={canWrite}
            />
          ))}
          {course.modules.length === 0 && (
            <GlassCard className="flex flex-col gap-2 p-6">
              <h2 className="s-h3">Still being written</h2>
              <p>The modules appear here once the course lead publishes them.</p>
            </GlassCard>
          )}
        </div>
        <div className="flex min-w-0 flex-[1_1_min(280px,100%)] flex-col gap-6">
          <ComingUp modules={course.modules} />
          <Before courses={course.prerequisites} />
        </div>
      </div>
    </div>
  );
}
