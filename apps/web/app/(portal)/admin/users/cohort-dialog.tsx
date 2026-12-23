import { Button, Checkbox, Dialog, Input, useToast } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { callApi } from '../../../../lib/api.ts';
import { useAction } from '../../../../lib/hooks.ts';
import { ROLE_NAMES, type Cohort, type Cohorts, type StaffPlace } from '../../../../lib/people.ts';

const isSame = (one: StaffPlace, other: StaffPlace) =>
  one.id === other.id && one.role === other.role;

export function CohortDialog({
  cohort,
  staff,
  onSaved,
  onClose,
}: {
  cohort: Cohort | undefined;
  staff: Cohorts['staff'];
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(cohort?.name ?? '');
  const [startsOn, setStartsOn] = useState(cohort?.startsOn ?? '');
  const [endsOn, setEndsOn] = useState(cohort?.endsOn ?? '');
  const [chosen, setChosen] = useState<StaffPlace[]>(cohort?.staff ?? []);
  /** Kept when only the second step fails, so that trying again does not make another. */
  const [madeId, setMadeId] = useState(cohort?.id);
  const { pending, error, run } = useAction(async () => {
    const facts = { name, startsOn, endsOn: endsOn || null };
    let id = madeId;
    if (id) {
      await callApi('PUT', `/cohorts/${id}`, facts);
    } else {
      ({ id } = await callApi<{ id: string }>('POST', '/cohorts', facts));
      setMadeId(id);
    }
    await callApi('PUT', `/cohorts/${id}/staff`, { staff: chosen });
    toast({ kind: 'success', title: 'Saved' });
    onSaved();
  });

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={cohort?.name ?? 'New cohort'}
      description="Reviewers and course leads see the work of students only in cohorts they look after."
      actions={
        <>
          <Button variant="primary" loading={pending} loadingLabel="Saving..." onClick={run}>
            Save the cohort
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Input
        label="Name"
        value={name}
        maxLength={100}
        error={error?.field('name')}
        onChange={({ target }) => {
          setName(target.value);
        }}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="First day"
          type="date"
          value={startsOn}
          error={error?.field('startsOn') && 'Choose the first day'}
          onChange={({ target }) => {
            setStartsOn(target.value);
          }}
        />
        <Input
          label="Last day, if known"
          type="date"
          value={endsOn}
          error={error?.field('endsOn')}
          onChange={({ target }) => {
            setEndsOn(target.value);
          }}
        />
      </div>
      <fieldset className="flex flex-col">
        <legend className="font-semibold">Who looks after it</legend>
        {staff.length === 0 && <p className="s-muted">Invite a reviewer or a course lead first.</p>}
        {staff.map(({ id, role, fullName }) => {
          const place = { id, role };
          return (
            <Checkbox
              key={`${id} ${role}`}
              label={`${fullName}, ${ROLE_NAMES[role].toLowerCase()}`}
              checked={chosen.some((other) => isSame(other, place))}
              onCheckedChange={(checked) => {
                setChosen(
                  checked ? [...chosen, place] : chosen.filter((other) => !isSame(other, place)),
                );
              }}
            />
          );
        })}
      </fieldset>
      <FormError>{error?.field('staff') ?? error?.summary}</FormError>
    </Dialog>
  );
}
