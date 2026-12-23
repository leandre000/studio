import type { ReviewAction } from '@studio/shared';
import { Button, Dialog, Textarea } from '@studio/ui';
import { useRef, useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { countOf } from '../../../../lib/courses.ts';
import { useAction } from '../../../../lib/hooks.ts';
import type { QueueItem } from '../../../../lib/review.ts';
import { useQueueSource } from './source.ts';

const ACTIONS: { action: ReviewAction; label: string }[] = [
  { action: 'verify', label: 'Verify all' },
  { action: 'request_revision', label: 'Request revision' },
  { action: 'feedback', label: 'Leave feedback' },
];

/** One decision and one note for several pieces of work (FR-REV-004). */
export function BatchDialog({
  items,
  onDecided,
  onClose,
}: {
  items: readonly QueueItem[];
  /** `refused`: how many could not be decided. The dialog then says which ones. */
  onDecided: (action: ReviewAction, refused: number) => void;
  onClose: () => void;
}) {
  const { decideAll } = useQueueSource();
  const [text, setText] = useState('');
  const [missing, setMissing] = useState<string>();
  const [refused, setRefused] = useState<{ item: QueueItem; reason: string }[]>([]);
  const chosen = useRef<ReviewAction>('verify');
  const [running, setRunning] = useState<ReviewAction>();
  const { pending, error, run } = useAction(async () => {
    const answer = await decideAll(items, chosen.current, text);
    const reasons = new Map(answer.refused.map(({ id, reason }) => [id, reason]));
    const left = items.flatMap((item) => {
      const reason = reasons.get(item.id);
      return reason === undefined ? [] : [{ item, reason }];
    });
    setRefused(left);
    onDecided(chosen.current, left.length);
  });
  const act = (action: ReviewAction) => {
    if (action !== 'verify' && text.trim() === '') {
      setMissing('Write what the students should know');
      return;
    }
    setMissing(undefined);
    chosen.current = action;
    setRunning(action);
    run();
  };

  if (refused.length > 0) {
    return (
      <Dialog
        open
        onOpenChange={onClose}
        title={`${countOf(refused.length, 'piece')} not decided`}
        description="The others are done. Open these one by one."
        actions={
          <Button variant="primary" onClick={onClose}>
            Back to the list
          </Button>
        }
      >
        <ul className="flex flex-col gap-3">
          {refused.map(({ item, reason }) => (
            <li key={item.id}>
              <p className="font-bold break-words">
                {item.student.fullName}, {item.title}
              </p>
              <p className="s-muted">{reason}</p>
            </li>
          ))}
        </ul>
      </Dialog>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={`Decide about ${countOf(items.length, 'piece')}`}
      description="Each student gets the same note. Only verify work that you have looked at."
      actions={ACTIONS.map(({ action, label }) => (
        <Button
          key={action}
          variant={action === 'verify' ? 'primary' : 'secondary'}
          loading={pending && running === action}
          onClick={() => {
            act(action);
          }}
        >
          {label}
        </Button>
      ))}
    >
      <Textarea
        label="Note to each student"
        rows={4}
        maxLength={4000}
        value={text}
        error={missing}
        onChange={({ target }) => {
          setText(target.value);
          setMissing(undefined);
        }}
      />
      <FormError>{error?.summary}</FormError>
      <section>
        <h3 className="s-h3">Chosen work</h3>
        <ul>
          {items.map(({ id, student, title }) => (
            <li key={id} className="py-1 break-words">
              <span className="font-bold">{student.fullName}</span>, {title}
            </li>
          ))}
        </ul>
      </section>
    </Dialog>
  );
}
