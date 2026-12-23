import { can } from '@studio/shared';
import { Button, Checkbox, Dialog, Textarea } from '@studio/ui';
import { useState } from 'react';
import { DownloadPdf } from '../../../../components/download-pdf.tsx';
import { FormError } from '../../../../components/form-parts.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import {
  approvePaper,
  returnPaper,
  takeBackPaper,
  type StaffPaper,
} from '../../../../lib/publishing.ts';
import { Adoptions } from './adoptions.tsx';

const CHECKS = [
  'The text says what the evidence shows',
  'No personal details in the text',
  'Photos show no exact location',
  'Sources are listed',
];
const COPY_CHECKS = [
  'Nothing in the text says who wrote it',
  'Nobody else is named without agreeing to it',
  'Nothing in it shows an exact location',
];

function ReturnDialog({
  paper,
  onDone,
  onClose,
}: {
  paper: StaffPaper;
  onDone: () => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const { pending, error, run } = useAction(async () => {
    await returnPaper(paper.id, message);
    onDone();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Ask for a change"
      description={`${paper.author} gets your words, makes the change and sends the paper again.`}
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            Send it back
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Textarea
        label="What has to change?"
        value={message}
        maxLength={2000}
        error={error?.field('message')}
        onChange={({ target }) => {
          setMessage(target.value);
        }}
      />
      <FormError>{error?.summary}</FormError>
    </Dialog>
  );
}

function RemoveDialog({
  paper,
  onDone,
  onClose,
}: {
  paper: StaffPaper;
  onDone: () => void;
  onClose: () => void;
}) {
  const { pending, error, run } = useAction(async () => {
    await takeBackPaper(paper.id);
    onDone();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Take this paper down?"
      description="Its link stops working at once, for everybody. This cannot be undone. The author can make a new paper from the same work."
      actions={
        <>
          <Button variant="danger" loading={pending} onClick={run}>
            Take it down
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
        </>
      }
    >
      <FormError>{error?.message}</FormError>
    </Dialog>
  );
}

/** What to look at before a paper is approved, and the decision. */
export function Approve({
  paper,
  onChanged,
  onDone,
}: {
  paper: StaffPaper;
  onChanged: () => void;
  /** With words that say what was done. */
  onDone: (done: string) => void;
}) {
  const isAdmin = can(usePortalSession().session.roles, 'users.manage');
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<'change' | 'removal'>();
  const { pending, error, run } = useAction(async () => {
    await approvePaper(paper.id);
    onDone(isCopy ? 'The copy is public' : 'Approved. The author was told');
  });
  const { id, title, author, course, cohort, status } = paper;
  const isCopy = status === 'checking';
  const isWaiting = isCopy || status === 'pending_approval';
  const checks = isCopy ? COPY_CHECKS : CHECKS;
  const firstName = author.split(' ', 1)[0] ?? author;
  return (
    <aside aria-label="Decide" className="queue__decide">
      <p className="s-muted">
        {course.code}, {course.title}
        {cohort && `. ${cohort}`}
      </p>
      {isWaiting && (
        <>
          <fieldset className="flex flex-col gap-1">
            <legend className="s-h3 pb-2">Before you approve</legend>
            {checks.map((check) => (
              <Checkbox
                key={check}
                label={check}
                checked={ticked.has(check)}
                onCheckedChange={(isTicked) => {
                  const next = new Set(ticked);
                  if (isTicked) next.add(check);
                  else next.delete(check);
                  setTicked(next);
                }}
              />
            ))}
          </fieldset>
          <FormError>{error?.message}</FormError>
          <Button
            variant="primary"
            fullWidth
            loading={pending}
            disabledReason={
              ticked.size < checks.length ? 'Check each point above first' : undefined
            }
            onClick={run}
          >
            {isCopy ? 'Make this copy public' : 'Approve this paper'}
          </Button>
          {!isCopy && (
            <Button
              fullWidth
              onClick={() => {
                setAsking('change');
              }}
            >
              Ask for a change
            </Button>
          )}
          <p className="s-small s-muted">
            {isCopy
              ? 'The author deleted their account, and had asked for a copy without their name. It is public again once you approve it.'
              : `${firstName} still chooses who can read it. Nothing is public yet.`}
          </p>
        </>
      )}
      {(status === 'approved' || status === 'published') && (
        <Adoptions paper={paper} onChanged={onChanged} />
      )}
      {status !== 'rendering' && <DownloadPdf at={`/publications/${id}`} />}
      {isAdmin && (
        <Button
          variant="ghost"
          onClick={() => {
            setAsking('removal');
          }}
        >
          Take it down
        </Button>
      )}
      {asking === 'change' && (
        <ReturnDialog
          paper={paper}
          onDone={() => {
            onDone('Sent back with your words');
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
      {asking === 'removal' && (
        <RemoveDialog
          paper={paper}
          onDone={() => {
            onDone(`${title} is taken down`);
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </aside>
  );
}
