import type { ReviewAction } from '@studio/shared';
import { Button, Checkbox, Textarea, useToast } from '@studio/ui';
import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AssignDialog } from '../../../../components/assign-dialog.tsx';
import { FormError } from '../../../../components/form-parts.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import { assign, firstNameOf, type Review } from '../../../../lib/review.ts';
import { useQueueSource } from './source.ts';

const KEYS = new Map<string, ReviewAction>([
  ['v', 'verify'],
  ['r', 'request_revision'],
  ['f', 'feedback'],
]);

/** The outcomes, a note, and the three things staff can do (FR-REV-003, FR-REV-004). */
export function Decide({
  review,
  hasShortcuts,
  onDecided,
  onChanged,
}: {
  review: Review;
  hasShortcuts: boolean;
  onDecided: (action: ReviewAction, review: Review) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { decide } = useQueueSource();
  const note = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState<string>();
  const [isAssigning, setIsAssigning] = useState(false);
  const chosen = useRef<ReviewAction>('verify');
  const [running, setRunning] = useState<ReviewAction>();
  const { pending, error, run } = useAction(async () => {
    await decide(review, chosen.current, text);
    setText('');
    onDecided(chosen.current, review);
  });
  const name = firstNameOf(review.student.fullName);
  const isOpen = review.decidedAt === null && !review.artifact.mine;

  const act = (action: ReviewAction) => {
    if (action !== 'verify' && text.trim() === '') {
      setMissing(
        action === 'feedback' ? 'Write your feedback here' : `Tell ${name} what to change`,
      );
      note.current?.focus();
      return;
    }
    setMissing(undefined);
    chosen.current = action;
    setRunning(action);
    run();
  };

  useEffect(() => {
    if (!hasShortcuts || !isOpen) return;
    const press = (event: KeyboardEvent) => {
      const { target, key, ctrlKey, metaKey, altKey, repeat } = event;
      if (ctrlKey || metaKey || altKey || repeat) return;
      if (target instanceof HTMLElement && target.closest('input, textarea, [role="dialog"]')) {
        return;
      }
      const action = KEYS.get(key.toLowerCase());
      if (action) act(action);
      else if (key.toLowerCase() === 'a' && review.mayAssign) setIsAssigning(true);
      else return;
      event.preventDefault();
    };
    addEventListener('keydown', press);
    return () => {
      removeEventListener('keydown', press);
    };
  });
  const hint = (key: string) => hasShortcuts && <kbd aria-hidden>{key}</kbd>;

  return (
    <section aria-label="Your decision" className="queue__decide">
      <ul className="flex flex-col gap-3">
        {review.outcomes.map(({ code, title }, index) => (
          <li key={code} className="flex flex-col gap-2">
            <h3 className="s-h3">Outcome {code}</h3>
            <p className="s-muted">{review.criteria[index]?.description || title}</p>
            {review.criteria[index]?.rubric.map(({ criterion, meets }, row) => (
              <Checkbox key={row} label={criterion} hint={meets || undefined} />
            ))}
          </li>
        ))}
      </ul>
      {review.criteria.some(({ rubric }) => rubric.length > 0) && (
        <p className="s-hint">The ticks help you check. They are not saved or shown to {name}.</p>
      )}
      {review.artifact.mine && <p>This is your own work, so somebody else decides about it.</p>}
      {review.decidedAt !== null && (
        <p>
          {review.status === 'verified'
            ? 'This is decided: it was verified.'
            : 'This is decided. If it is sent again, it comes back to the queue.'}
        </p>
      )}
      {isOpen && (
        <>
          <Textarea
            ref={note}
            label={`Note to ${name}`}
            rows={4}
            maxLength={4000}
            value={text}
            error={missing}
            onChange={({ target }) => {
              setText(target.value);
              setMissing(undefined);
            }}
          />
          <div className="flex flex-col gap-3">
            <Button
              variant="primary"
              fullWidth
              loading={pending && running === 'verify'}
              aria-keyshortcuts={hasShortcuts ? 'v' : undefined}
              onClick={() => {
                act('verify');
              }}
            >
              Verify {review.outcomes.length === 1 ? 'outcome' : 'outcomes'} {hint('V')}
            </Button>
            <Button
              fullWidth
              loading={pending && running === 'request_revision'}
              icon={<RotateCcw size={18} strokeWidth={1.75} aria-hidden />}
              aria-keyshortcuts={hasShortcuts ? 'r' : undefined}
              onClick={() => {
                act('request_revision');
              }}
            >
              Request revision {hint('R')}
            </Button>
            <div className="flex flex-wrap justify-between">
              <Button
                variant="ghost"
                loading={pending && running === 'feedback'}
                aria-keyshortcuts={hasShortcuts ? 'f' : undefined}
                onClick={() => {
                  act('feedback');
                }}
              >
                Leave feedback {hint('F')}
              </Button>
              {review.mayAssign && (
                <Button
                  variant="ghost"
                  aria-keyshortcuts={hasShortcuts ? 'a' : undefined}
                  onClick={() => {
                    setIsAssigning(true);
                  }}
                >
                  Assign {hint('A')}
                </Button>
              )}
            </div>
          </div>
          <FormError>{error?.summary}</FormError>
        </>
      )}
      {isAssigning && (
        <AssignDialog
          title="Who reviews this?"
          description="They get an email. They see this piece of work, and nothing else from other cohorts."
          nobody="Anybody in the cohort"
          current={review.assignee?.id}
          onAssign={(staffId) => assign(review.id, staffId)}
          onAssigned={() => {
            setIsAssigning(false);
            toast({ kind: 'success', title: 'Assigned' });
            onChanged();
          }}
          onClose={() => {
            setIsAssigning(false);
          }}
        />
      )}
    </section>
  );
}
