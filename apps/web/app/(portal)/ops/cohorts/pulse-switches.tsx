import { Switch, useToast } from '@studio/ui';
import { useState } from 'react';
import { ApiError } from '../../../../lib/api.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getPulseCohorts, openPulse, type PulseCohort } from '../../../../lib/pulse.ts';

function CohortSwitch({ cohort }: { cohort: PulseCohort }) {
  const [isOpen, setIsOpen] = useState(cohort.isOpen);
  const toast = useToast();
  return (
    <Switch
      label={`Pulse for ${cohort.name}`}
      checked={isOpen}
      onCheckedChange={(next) => {
        setIsOpen(next);
        openPulse(cohort.id, next).catch((problem: unknown) => {
          setIsOpen(isOpen);
          toast({
            kind: 'problem',
            title: 'That was not saved',
            detail: problem instanceof ApiError ? problem.message : new ApiError().message,
          });
        });
      }}
    />
  );
}

/** A course lead lets a cohort share good news (FR-ENG-005). */
export function PulseSwitches({ cohortId }: { cohortId: string }) {
  const { data } = useLoaded(getPulseCohorts, '');
  const cohorts = data?.cohorts.filter(({ id }) => cohortId === '' || id === cohortId) ?? [];
  if (cohorts.length === 0) return null;
  return (
    <section className="s-card s-card--flat flex flex-col gap-2">
      <h2 className="s-h3">Pulse: good news in the class</h2>
      <p className="s-muted">
        When it is on, students can choose to share which outcomes they get verified, with their
        first name, and to cheer each other on. It only shows students who said yes.
      </p>
      {cohorts.map((cohort) => (
        <CohortSwitch key={cohort.id} cohort={cohort} />
      ))}
    </section>
  );
}
