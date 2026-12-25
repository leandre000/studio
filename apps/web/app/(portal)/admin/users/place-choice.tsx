import type { CourseCode } from '@studio/shared';
import { Checkbox, Select } from '@studio/ui';
import Link from 'next/link';
import { getPathway } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import type { Cohort } from '../../../../lib/people.ts';

const NONE = 'none';

export function CohortChoice({
  cohorts,
  value,
  onChange,
}: {
  cohorts: Cohort[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  return (
    <Select
      label="Cohort"
      value={value ?? NONE}
      options={[
        { value: NONE, label: 'None yet' },
        ...cohorts.map(({ id, name }) => ({ value: id, label: name })),
      ]}
      onValueChange={(id) => {
        onChange(id === NONE ? undefined : id);
      }}
    />
  );
}

/** Every course, and the ones that students can join. A published course has outcomes. */
export function useCourses() {
  const { data } = useLoaded(getPathway, '');
  const open = data?.courses.filter(({ outcomeCount }) => outcomeCount > 0);
  return { all: data?.courses, open: open?.map(({ code }) => code) };
}
export type Courses = ReturnType<typeof useCourses>;

/** The courses a student follows. Ones they already follow cannot be taken away. */
export function CourseChoice({
  courses: { all, open },
  value,
  kept = [],
  onChange,
}: {
  courses: Courses;
  value: readonly CourseCode[];
  kept?: readonly CourseCode[];
  onChange: (codes: CourseCode[]) => void;
}) {
  if (open?.length === 0) {
    return (
      <p className="rounded-2xl bg-(--disc) p-4">
        No course is published yet, so nobody can join a cohort.{' '}
        <Link href="/ops/builder" className="link">
          Write and publish a course
        </Link>{' '}
        first. You can already invite people without a cohort, and add them to it later.
      </p>
    );
  }
  const reasonFor = (code: CourseCode) => {
    if (kept.includes(code)) return 'Already joined';
    return open?.includes(code) ? undefined : 'Not published yet';
  };
  return (
    <fieldset className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-x-4">
      <legend className="font-semibold">Courses</legend>
      {all?.map(({ code, title }) => (
        <Checkbox
          key={code}
          label={`${code}, ${title}`}
          checked={value.includes(code)}
          disabledReason={reasonFor(code)}
          onCheckedChange={(checked) => {
            onChange(checked ? [...value, code] : value.filter((other) => other !== code));
          }}
        />
      ))}
    </fieldset>
  );
}
