import type { CourseCode } from '@studio/shared';
import { Checkbox, Select } from '@studio/ui';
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

/** The courses a student follows. Ones they already follow cannot be taken away. */
export function CourseChoice({
  value,
  kept = [],
  onChange,
}: {
  value: readonly CourseCode[];
  kept?: readonly CourseCode[];
  onChange: (codes: CourseCode[]) => void;
}) {
  const { data } = useLoaded(getPathway, '');
  return (
    <fieldset className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-x-4">
      <legend className="font-semibold">Courses</legend>
      {data?.courses.map(({ code, title }) => (
        <Checkbox
          key={code}
          label={`${code}, ${title}`}
          checked={value.includes(code)}
          disabledReason={kept.includes(code) ? 'Already joined' : undefined}
          onCheckedChange={(checked) => {
            onChange(checked ? [...value, code] : value.filter((other) => other !== code));
          }}
        />
      ))}
    </fieldset>
  );
}
