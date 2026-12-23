import { Select } from '@studio/ui';

const ALL = 'all';

/** Nothing to choose with only one cohort. */
export function CohortSelect({
  cohorts,
  value,
  onChange,
}: {
  cohorts: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (cohorts.length < 2) return null;
  return (
    <div className="w-full sm:w-[280px]">
      <Select
        label="Cohort"
        value={value || ALL}
        options={[
          { value: ALL, label: 'All cohorts' },
          ...cohorts.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        onValueChange={(id) => {
          onChange(id === ALL ? '' : id);
        }}
      />
    </div>
  );
}
