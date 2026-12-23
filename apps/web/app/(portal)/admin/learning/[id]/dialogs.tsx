import type { TrackContent } from '@studio/shared';
import { Button, Dialog, useToast } from '@studio/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormError } from '../../../../../components/form-parts.tsx';
import type { DraftSaver } from '../../../../../lib/draft-saver.ts';
import { useAction } from '../../../../../lib/hooks.ts';
import { discardTrack, publishTrack, type TrackVersion } from '../../../../../lib/learning.ts';

interface Props {
  version: TrackVersion;
  saver: DraftSaver<TrackContent>;
  onClose: () => void;
}

export function PublishDialog({ version, saver, onClose }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [isUnsaved, setIsUnsaved] = useState(false);
  const { pending, error, run } = useAction(async () => {
    const isSaved = await saver.flush();
    setIsUnsaved(!isSaved);
    if (!isSaved) return;
    await publishTrack(version.id, saver.revision);
    toast({ kind: 'success', title: `Version ${version.versionNo} is published` });
    router.push('/admin/learning');
  });
  const missing = error?.problemsIn('content') ?? [];
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={`Publish version ${version.versionNo}?`}
      description="All staff see it from now on. Lessons that somebody finished stay finished."
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            Publish it
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Not yet
          </Button>
        </>
      }
    >
      {missing.length > 0 && (
        <div role="alert" className="flex flex-col gap-1">
          <p className="font-bold">Before you can publish:</p>
          <ul className="list-disc pl-5">
            {missing.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}
      <FormError>
        {isUnsaved
          ? 'Your last changes are not saved yet, so nothing was published.'
          : error?.summary}
      </FormError>
    </Dialog>
  );
}

export function DiscardDialog({ version, saver, onClose }: Props) {
  const router = useRouter();
  const { pending, error, run } = useAction(async () => {
    // So that a save that is still on its way does not find the draft gone.
    await saver.flush();
    await discardTrack(version.id);
    router.push('/admin/learning');
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Throw this draft away?"
      description={`Everything in version ${version.versionNo} is lost. What staff see now stays as it is.`}
      actions={
        <>
          <Button variant="danger" loading={pending} onClick={run}>
            Throw it away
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
