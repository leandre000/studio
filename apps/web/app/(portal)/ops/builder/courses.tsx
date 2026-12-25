'use client';

import { Badge, Button, StatusBadge } from '@studio/ui';
import { CircleCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormError } from '../../../../components/form-parts.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Picture } from '../../../../components/picture.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { getCourseVersions, startDraft, type CourseEntry } from '../../../../lib/builder.ts';
import { countOf, dayInKigali, pictureOf } from '../../../../lib/courses.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';

type Version = CourseEntry['versions'][number];

function aboutVersion({ status, modules, students, publishedAt }: Version): string {
  const parts = [countOf(modules, 'module')];
  if (status !== 'draft') parts.push(countOf(students, 'student'));
  if (publishedAt) parts.push(`published ${dayInKigali(publishedAt)}`);
  return parts.join(', ');
}

function StartDraft({ course }: { course: CourseEntry }) {
  const router = useRouter();
  const { pending, error, run } = useAction(async () => {
    const { id } = await startDraft(course.code);
    router.push(`/ops/builder/${id}`);
  });
  const next = (course.versions[0]?.versionNo ?? 0) + 1;
  const label = next === 1 ? 'Write this course' : `Start version ${next}`;
  return (
    <div className="flex flex-col gap-2">
      <Button loading={pending} aria-label={`${label}: ${course.title}`} onClick={run}>
        {label}
      </Button>
      <FormError>{error?.message}</FormError>
    </div>
  );
}

function CourseCard({ course }: { course: CourseEntry }) {
  const { code, title, versions, mayEdit } = course;
  const hasDraft = versions.some(({ status }) => status === 'draft');
  return (
    <li className="s-card s-card--flat flex flex-col gap-4 p-5">
      <div className="flex items-center gap-4">
        <Picture name={pictureOf(code)} size={56} />
        <div className="min-w-0 flex-1">
          <p className="s-small s-muted">{code}</p>
          <h2 className="s-h3">{title}</h2>
        </div>
      </div>
      {mayEdit && !hasDraft && (
        <div>
          <StartDraft course={course} />
        </div>
      )}
      {versions.length === 0 && <p className="s-muted">Nobody has written this course yet.</p>}
      {versions.length > 0 && (
        <ul className="divide-line divide-y">
          {versions.map((version) => (
            <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 py-1">
              <LaterLink href={`/ops/builder/${version.id}`} className="staff-link">
                <span>
                  <span className="sr-only">{title}, </span>Version {version.versionNo}
                </span>
                <span className="s-small s-muted font-normal">{aboutVersion(version)}</span>
              </LaterLink>
              {version.status === 'draft' && <StatusBadge status="draft" />}
              {version.status === 'published' && (
                <Badge icon={<CircleCheck size={16} strokeWidth={1.75} aria-hidden />}>
                  For new students
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Every course and its versions (FR-ADM-001, FR-ADM-002). */
export function Courses() {
  const { data, error } = useLoaded(getCourseVersions, '');
  if (!data) return <Waking error={error} />;
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header>
        <h1 className="text-2xl leading-8 font-extrabold">Courses and rubrics</h1>
        <p className="s-muted">
          A change makes a new version. Students stay on the one they started.
        </p>
      </header>
      {data.courses.every(({ mayEdit }) => !mayEdit) && (
        <p className="rounded-2xl bg-(--disc) p-4">
          You can change a course once students of your cohorts take it. An administrator puts them
          on it.
        </p>
      )}
      <ul className="grid gap-5 lg:grid-cols-2">
        {data.courses.map((course) => (
          <CourseCard key={course.code} course={course} />
        ))}
      </ul>
    </div>
  );
}
