import { Button, Dialog, Input, Select } from '@studio/ui';
import { useState } from 'react';
import { getCourse, getPathway } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { NO_FILTERS, type Filters } from './filters.ts';

const FIRST_COURSE = 'RES 101';
/** A choice needs a value, and nothing chosen has none. */
const ANY = 'any';
const any = (label: string) => ({ value: ANY, label });

const STATES = [
  { value: 'open', label: 'Everything without a decision' },
  { value: 'waiting', label: 'Nobody has answered yet' },
  { value: 'answered', label: 'Answered, without a decision' },
  { value: 'decided', label: 'Decided' },
];
const STANDINGS = [
  any('Any'),
  { value: 'at_risk', label: 'Almost over' },
  { value: 'late', label: 'Over' },
];
const SORTS = [
  { value: 'oldest', label: 'Waiting longest first' },
  { value: 'newest', label: 'Newest first' },
  { value: 'student', label: 'By student' },
];

export function FilterDialog({
  filters,
  onChange,
  onClose,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const { data: pathway } = useLoaded(getPathway, '');
  const { data: course } = useLoaded(getCourse, draft.course || FIRST_COURSE);
  const set = (change: Partial<Filters>) => {
    setDraft({ ...draft, ...change });
  };
  const choice = (name: 'course' | 'module' | 'standing') => ({
    value: draft[name] || ANY,
    onValueChange: (value: string) => {
      set({
        [name]: value === ANY ? '' : value,
        ...(name === 'course' && { module: '' }),
      });
    },
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Filter the queue"
      description="Choose what the list shows, and in which order."
      actions={
        <>
          <Button
            variant="primary"
            onClick={() => {
              onChange(draft);
            }}
          >
            Show these
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              onChange({ ...NO_FILTERS, whose: filters.whose });
            }}
          >
            Clear the filter
          </Button>
        </>
      }
    >
      <Input
        label="Student"
        hint="Part of the name is enough."
        type="search"
        maxLength={100}
        value={draft.student}
        onChange={({ target }) => {
          set({ student: target.value });
        }}
      />
      <Select
        label="Status"
        options={STATES}
        value={draft.state}
        onValueChange={(state) => {
          set({ state });
        }}
      />
      <Select label="Time to answer" options={STANDINGS} {...choice('standing')} />
      <Select
        label="Course"
        options={[
          any('All courses'),
          ...(pathway?.courses ?? []).map(({ code, title }) => ({
            value: code,
            label: `${code}, ${title}`,
          })),
        ]}
        {...choice('course')}
      />
      <Select
        label="Module"
        options={[
          any('All modules'),
          ...(draft.course === '' ? [] : (course?.modules ?? [])).map(
            ({ id, position, title }) => ({ value: id, label: `${position}. ${title}` }),
          ),
        ]}
        {...(draft.course === '' && { disabledReason: 'Choose a course first' })}
        {...choice('module')}
      />
      <Select
        label="Order"
        options={SORTS}
        value={draft.sort}
        onValueChange={(sort) => {
          set({ sort });
        }}
      />
    </Dialog>
  );
}
