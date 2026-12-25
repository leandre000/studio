import { Button } from '@studio/ui';
import { Plus } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { countOf } from '../../../../lib/courses.ts';
import { longDay, type Cohort, type Cohorts } from '../../../../lib/people.ts';

const CohortDialog = dynamic(async () => (await import('./cohort-dialog.tsx')).CohortDialog);

const StudentsDialog = dynamic(async () => (await import('./students-dialog.tsx')).StudentsDialog);

const datesOf = ({ startsOn, endsOn }: Cohort) =>
  endsOn ? `${longDay(startsOn)} to ${longDay(endsOn)}` : `From ${longDay(startsOn)}`;

export function CohortList({ cohorts, staff, onChanged }: Cohorts & { onChanged: () => void }) {
  const [open, setOpen] = useState<Cohort | 'new'>();
  const [filled, setFilled] = useState<Cohort>();
  const namesOf = (cohort: Cohort) =>
    [...new Set(cohort.staff.map(({ id }) => id))]
      .map((id) => staff.find((person) => person.id === id)?.fullName)
      .filter((name) => name !== undefined)
      .join(', ');

  return (
    <section aria-labelledby="cohorts" className="s-card s-card--flat flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cohorts" className="s-h3">
          Cohorts
        </h2>
        <Button
          icon={<Plus size={18} strokeWidth={1.75} aria-hidden />}
          onClick={() => {
            setOpen('new');
          }}
        >
          New cohort
        </Button>
      </div>
      {cohorts.length === 0 && (
        <p className="s-muted">Make a cohort first, then invite its students and staff.</p>
      )}
      <ul className="divide-line divide-y">
        {cohorts.map((cohort) => (
          <li key={cohort.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
            <span className="flex min-w-0 flex-[2_1_240px] flex-col">
              <span className="font-bold break-words">{cohort.name}</span>
              <span className="s-small s-muted">{datesOf(cohort)}</span>
            </span>
            <span className="s-small flex-[2_1_240px]">
              {countOf(cohort.students, 'student')}.{' '}
              {cohort.staff.length > 0
                ? `Looked after by ${namesOf(cohort)}`
                : 'Nobody looks after it yet'}
            </span>
            <Button
              aria-label={`Students of ${cohort.name}`}
              onClick={() => {
                setFilled(cohort);
              }}
            >
              Students
            </Button>
            <Button
              aria-label={`Manage ${cohort.name}`}
              onClick={() => {
                setOpen(cohort);
              }}
            >
              Manage
            </Button>
          </li>
        ))}
      </ul>
      {filled && (
        <StudentsDialog
          cohort={filled}
          onSaved={() => {
            setFilled(undefined);
            onChanged();
          }}
          onClose={() => {
            setFilled(undefined);
          }}
        />
      )}
      {open && (
        <CohortDialog
          cohort={open === 'new' ? undefined : open}
          staff={staff}
          onSaved={() => {
            setOpen(undefined);
            onChanged();
          }}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
    </section>
  );
}
