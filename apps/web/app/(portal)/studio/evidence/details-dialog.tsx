import type { Scanning } from '@studio/shared';
import { statusAfter } from '@studio/shared';
import { Button, Dialog, Textarea, useToast } from '@studio/ui';
import { useRef, useState } from 'react';
import { FormError, GhostLink } from '../../../../components/form-parts.tsx';
import {
  describeEvidence,
  downloadEvidence,
  getVersions,
  problemWithEvidence,
  REJECTED,
  removeEvidence,
  type Evidence,
  type EvidenceDetails,
  type EvidenceVersion,
} from '../../../../lib/evidence.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { sendForReview } from '../../../../lib/review.ts';
import { DetailsForm } from './details-form.tsx';

const WHEN = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Kigali',
});

const noteOn = ({ state, rejectedReason }: EvidenceVersion) => {
  if (rejectedReason) return REJECTED[rejectedReason];
  if (state === 'checking') return 'Being checked.';
  return state === 'uploading' ? 'The upload did not finish.' : undefined;
};

function DownloadButton({ id, version }: { id: string; version: EvidenceVersion }) {
  const { pending, error, run } = useAction(() => downloadEvidence(id, version.versionNo));
  return (
    <span className="flex flex-col gap-1">
      <Button loading={pending} aria-label={`Download version ${version.versionNo}`} onClick={run}>
        Download
      </Button>
      <FormError>{error?.message}</FormError>
    </span>
  );
}

function Versions({ evidence }: { evidence: Evidence }) {
  const newest = evidence.next ?? evidence.current;
  // Read again when the newest one changes.
  const { data } = useLoaded(loadVersions, `${evidence.id}|${newest.versionNo}${newest.state}`);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-bold">Files</h3>
      <ul className="flex flex-col gap-2">
        {data?.versions.map((version) => (
          <li
            key={version.versionNo}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-(--disc) p-4"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-bold break-words">{version.fileName}</span>
              <span className="s-small s-muted">
                Version {version.versionNo}, {WHEN.format(new Date(version.createdAt))}
                {version.versionNo === evidence.verifiedVersion && ', verified'}
              </span>
              {noteOn(version) && <span className="s-small">{noteOn(version)}</span>}
            </span>
            {version.state === 'ready' && <DownloadButton id={evidence.id} version={version} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

const loadVersions = (key: string) => getVersions(key.split('|', 1)[0] ?? '');

export function DetailsDialog({
  evidence,
  scanning,
  canReplace,
  onReplace,
  onChanged,
  onClose,
}: {
  evidence: Evidence;
  scanning: Scanning;
  canReplace: boolean;
  onReplace: (file: File) => Promise<void>;
  onChanged: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [note, setNote] = useState('');
  const [saved] = useState<EvidenceDetails>({
    title: evidence.title,
    description: evidence.description,
    capturedOn: evidence.capturedOn,
    outcomeIds: evidence.outcomes.map(({ id }) => id),
  });
  const [details, setDetails] = useState(saved);
  const submit = useAction(async () => {
    if (details !== saved) await describeEvidence(evidence.id, details);
    await sendForReview(evidence.id, note);
    toast({ kind: 'success', title: 'Sent to your reviewers' });
    onChanged();
    onClose();
  });
  const save = useAction(async () => {
    await describeEvidence(evidence.id, details);
    toast({ kind: 'success', title: 'Saved' });
    onChanged();
    onClose();
  });
  const remove = useAction(async () => {
    await removeEvidence(evidence.id);
    toast({ kind: 'success', title: 'Taken off your board' });
    onChanged();
    onClose();
  });
  const chosen = useRef<File>(undefined);
  const replace = useAction(async () => {
    if (!chosen.current) return;
    await onReplace(chosen.current);
    onClose();
  });
  const isLocked = evidence.verifiedVersion !== null || evidence.status === 'under_review';

  // A newer file that is still being checked would otherwise arrive after the review started.
  const canSend =
    statusAfter(evidence.status, 'submit') !== undefined &&
    evidence.current.state === 'ready' &&
    evidence.next?.state !== 'checking';

  if (isSending) {
    return (
      <Dialog
        open
        onOpenChange={onClose}
        title="Send for review"
        description={`Your reviewers look at ${evidence.title}, version ${evidence.current.versionNo}. They aim to answer within a day.`}
        actions={
          <>
            <Button variant="primary" loading={submit.pending} onClick={submit.run}>
              Send it
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setIsSending(false);
              }}
            >
              Not yet
            </Button>
          </>
        }
      >
        <Textarea
          label="A note for your reviewer (optional)"
          hint="What should they look at? What did you change?"
          maxLength={2000}
          value={note}
          onChange={({ target }) => {
            setNote(target.value);
          }}
        />
        <FormError>{submit.error?.message}</FormError>
      </Dialog>
    );
  }
  if (isRemoving) {
    return (
      <Dialog
        open
        onOpenChange={onClose}
        title="Take this off your board?"
        description={`${evidence.title} will no longer count for its outcomes.`}
        actions={
          <>
            <Button variant="danger" loading={remove.pending} onClick={remove.run}>
              Take it off
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setIsRemoving(false);
              }}
            >
              Keep it
            </Button>
          </>
        }
      >
        <FormError>{remove.error?.message}</FormError>
      </Dialog>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={evidence.title}
      description="Change what you wrote, or put a newer file in its place."
      actions={
        <>
          {canSend && (
            <Button
              variant="primary"
              onClick={() => {
                setIsSending(true);
              }}
            >
              Send for review
            </Button>
          )}
          <Button
            variant={canSend ? 'secondary' : 'primary'}
            loading={save.pending}
            onClick={save.run}
          >
            Save changes
          </Button>
          {canReplace && (
            <Button loading={replace.pending} onClick={() => picker.current?.click()}>
              Replace the file
            </Button>
          )}
          {!isLocked && (
            <Button
              variant="ghost"
              onClick={() => {
                setIsRemoving(true);
              }}
            >
              Take it off the board
            </Button>
          )}
        </>
      }
    >
      {evidence.status === 'revision_needed' && (
        <GhostLink href={`/studio/feedback?about=${evidence.id}`}>See what to change</GhostLink>
      )}
      <Versions evidence={evidence} />
      <DetailsForm
        course={evidence.courseCode}
        details={details}
        error={save.error}
        onChange={setDetails}
      />
      <FormError>{save.error?.summary ?? replace.error?.message}</FormError>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label="The newer file"
        onChange={({ target }) => {
          const file = target.files?.[0];
          target.value = '';
          if (!file) return;
          const problem = problemWithEvidence(file, scanning);
          if (problem) toast({ kind: 'problem', title: 'Not added', detail: problem });
          else {
            chosen.current = file;
            replace.run();
          }
        }}
      />
    </Dialog>
  );
}
