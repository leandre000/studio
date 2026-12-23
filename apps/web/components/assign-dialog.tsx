import { Button, Dialog, Select } from '@studio/ui';
import { useState } from 'react';
import { countOf } from '../lib/courses.ts';
import { useAction, useLoaded } from '../lib/hooks.ts';
import { getReviewStaff } from '../lib/review.ts';
import { FormError } from './form-parts.tsx';

const NOBODY = 'nobody';

/** Gives one piece of work to a member of staff. */
export function AssignDialog({
  title,
  description,
  nobody,
  current,
  onAssign,
  onAssigned,
  onClose,
}: {
  title: string;
  description: string;
  /** What it means when nobody in particular has it. */
  nobody: string;
  current: string | undefined;
  onAssign: (staffId: string | null) => Promise<void>;
  onAssigned: () => void;
  onClose: () => void;
}) {
  const { data } = useLoaded(getReviewStaff, '');
  const [chosen, setChosen] = useState(current ?? NOBODY);
  const { pending, error, run } = useAction(async () => {
    await onAssign(chosen === NOBODY ? null : chosen);
    onAssigned();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={title}
      description={description}
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            Assign
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Select
        label="Reviewer"
        value={chosen}
        onValueChange={setChosen}
        options={[
          { value: NOBODY, label: nobody },
          ...(data?.staff ?? []).map(({ id, fullName, openReviews }) => ({
            value: id,
            label: `${fullName}, ${countOf(openReviews, 'open review')}`,
          })),
        ]}
      />
      <FormError>{error?.message}</FormError>
    </Dialog>
  );
}
