import { Button, Dialog, useToast } from '@studio/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormError } from '../../../../../components/form-parts.tsx';
import {
  discardDraft,
  publishDraft,
  unusedMilestones,
  type Content,
  type CourseVersion,
} from '../../../../../lib/builder.ts';
import { countOf } from '../../../../../lib/courses.ts';
import type { DraftSaver } from '../../../../../lib/draft-saver.ts';
import { MILESTONE_NAMES } from '../../../../../lib/home.ts';
import { useAction } from '../../../../../lib/hooks.ts';

interface Props {
  version: CourseVersion;
  saver: DraftSaver<Content>;
  onClose: () => void;
}

/** Nothing here stops anybody, because a course may be meant this way. */
function warningsAbout(content: Content, now: number): string[] {
  const unused = unusedMilestones(content);
  const past = content.modules.filter(({ dueAt }) => dueAt && new Date(dueAt).getTime() < now);
  return [
    ...(unused.length > 0
      ? [
          `No needed outcome belongs to ${unused.map((name) => MILESTONE_NAMES[name]).join(', ')}. Students will see “Not part of this course” there.`,
        ]
      : []),
    ...(past.length > 0
      ? [`The deadline of ${countOf(past.length, 'module')} is already in the past.`]
      : []),
  ];
}

export function PublishDialog({ version, content, saver, onClose }: Props & { content: Content }) {
  const router = useRouter();
  const toast = useToast();
  const [warnings] = useState(() => warningsAbout(content, Date.now()));
  const [isUnsaved, setIsUnsaved] = useState(false);
  const { pending, error, run } = useAction(async () => {
    const isSaved = await saver.flush();
    setIsUnsaved(!isSaved);
    if (!isSaved) return;
    await publishDraft(version.id, saver.revision);
    toast({ kind: 'success', title: `Version ${version.versionNo} is published` });
    router.push('/ops/builder');
  });
  const missing = error?.problemsIn('modules') ?? [];
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={`Publish version ${version.versionNo}?`}
      description="New students start on it from now on. A published version cannot be changed. For another change, you start the next one."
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
      {warnings.length > 0 && (
        <ul className="flex flex-col gap-2 rounded-2xl bg-(--disc) p-4">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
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
    await discardDraft(version.id);
    router.push('/ops/builder');
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Throw this draft away?"
      description={`Everything in version ${version.versionNo} is lost. The versions that students are on stay as they are.`}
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
