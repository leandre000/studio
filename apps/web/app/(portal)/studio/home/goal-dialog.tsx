import { Button, Dialog, Input } from '@studio/ui';
import { useId, useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import { setWeeklyGoal } from '../../../../lib/home.ts';

const LEAST = 100;
const MOST = 20_000;

export function GoalDialog({
  goal,
  onClose,
  onSaved,
}: {
  goal: number;
  onClose: () => void;
  onSaved: (goal: number) => void;
}) {
  const formId = useId();
  const [text, setText] = useState(String(goal));
  const { pending, error, onSubmit } = useAction(async () => {
    await setWeeklyGoal(Number(text));
    onSaved(Number(text));
    onClose();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Your goal for a week"
      description="Pick what fits your week. Only you can see it, and you can change it any time."
      actions={
        <>
          <Button variant="primary" type="submit" form={formId} loading={pending}>
            Save
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit}>
        <Input
          label="Words a week"
          type="number"
          inputMode="numeric"
          min={LEAST}
          max={MOST}
          required
          value={text}
          error={error?.field('weeklyGoalWords')}
          onChange={({ target }) => {
            setText(target.value);
          }}
        />
        <FormError>{error?.summary}</FormError>
      </form>
    </Dialog>
  );
}
