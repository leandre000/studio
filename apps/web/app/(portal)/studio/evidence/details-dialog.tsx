import { Button, Dialog, useToast } from '@studio/ui';
import { useRef, useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import {
  describeEvidence,
  downloadEvidence,
  getVersions,
  problemWith,
  REJECTED,
  removeEvidence,
  type Evidence,
  type EvidenceDetails,
  type EvidenceVersion,
} from '../../../../lib/evidence.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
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
  canReplace,
  onReplace,
  onChanged,
  onClose,
}: {
  evidence: Evidence;
  canReplace: boolean;
  onReplace: (file: File) => Promise<void>;
  onChanged: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [details, setDetails] = useState<EvidenceDetails>({
    title: evidence.title,
    description: evidence.description,
    capturedOn: evidence.capturedOn,
    outcomeIds: evidence.outcomes.map(({ id }) => id),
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
          <Button variant="primary" loading={save.pending} onClick={save.run}>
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
          const problem = problemWith(file);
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
