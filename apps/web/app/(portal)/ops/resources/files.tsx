'use client';

import { Button, Dialog, useToast } from '@studio/ui';
import { Info, Upload } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { OpenResource } from '../../../../components/teaching-file.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { ApiError } from '../../../../lib/api.ts';
import { REJECTED } from '../../../../lib/evidence.ts';
import type { Slot } from '../../../../lib/files.ts';
import { useAction, useWatched } from '../../../../lib/hooks.ts';
import {
  aboutFile,
  getResources,
  placeOf,
  removeResource,
  sendResource,
  type Resource,
  type Resources,
} from '../../../../lib/resources.ts';

const AddDialog = dynamic(async () => (await import('./add-dialog.tsx')).AddDialog);

const isWaiting = ({ resources }: Resources) => resources.some(({ state }) => state === 'checking');

function RemoveDialog({
  resource,
  onRemoved,
  onClose,
}: {
  resource: Resource;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const { pending, error, run } = useAction(async () => {
    await removeResource(resource.id);
    onRemoved();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Take this file away?"
      description={`Students will no longer find ${resource.title}.`}
      actions={
        <>
          <Button variant="danger" loading={pending} onClick={run}>
            Take it away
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

/** What a member of staff needs to know about a file that students cannot see yet. */
function stateOf({ state, rejectedReason }: Resource, percent: number | undefined): string {
  if (percent !== undefined) return `Sending, ${percent}%`;
  if (state === 'ready') return 'Students can open it';
  if (state === 'checking') return 'Being checked';
  if (rejectedReason) return REJECTED[rejectedReason];
  return 'The upload did not finish. Remove it, and add it again.';
}

function FileRow({
  file,
  percent,
  onRemove,
}: {
  file: Resource;
  percent: number | undefined;
  onRemove: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
      <span className="flex min-w-0 flex-[2_1_220px] flex-col">
        <span className="font-bold break-words">{file.title}</span>
        <span className="s-small s-muted">{aboutFile(file)}</span>
      </span>
      <span className="s-small flex-[1_1_180px]">{stateOf(file, percent)}</span>
      <span className="flex flex-wrap gap-2">
        {file.state === 'ready' && <OpenResource resource={file} about={placeOf(file)} />}
        {file.canRemove && percent === undefined && (
          <Button variant="ghost" aria-label={`Remove ${file.title}`} onClick={onRemove}>
            Remove
          </Button>
        )}
      </span>
    </li>
  );
}

export function TeachingFiles() {
  const { data, error, reload } = useWatched(getResources, isWaiting);
  const toast = useToast();
  const [isAdding, setIsAdding] = useState(false);
  const [removing, setRemoving] = useState<Resource>();
  /** How much of each file has been sent, in percent. */
  const [sending, setSending] = useState<ReadonlyMap<string, number>>(new Map());
  if (!data) return <Waking error={error} />;

  const send = async (slot: Slot, file: File) => {
    const show = (sent: number) => {
      setSending((all) => new Map(all).set(slot.id, Math.round((sent / file.size) * 100)));
    };
    show(0);
    reload();
    try {
      await sendResource(slot, file, show);
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      toast({ kind: 'problem', title: `${file.name} was not sent`, detail: problem.message });
    } finally {
      setSending((all) => new Map([...all].filter(([id]) => id !== slot.id)));
      reload();
    }
  };

  const byModule = Map.groupBy(data.resources, ({ moduleId }) => moduleId);

  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-[1_1_320px]">
          <h1 className="text-2xl leading-8 font-extrabold">Teaching files</h1>
          <p className="s-muted">Slides, handouts and data, shown to students with their module.</p>
        </div>
        {data.uploadsOpen && (
          <Button
            variant="primary"
            icon={<Upload size={20} strokeWidth={1.75} aria-hidden />}
            onClick={() => {
              setIsAdding(true);
            }}
          >
            Add a file
          </Button>
        )}
      </header>
      {data.uploadsOpen && data.testDataOnly && (
        <p className="flex items-start gap-3 rounded-2xl bg-(--disc) p-4">
          <Info size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            <strong>Test data only.</strong> Files are not scanned here yet, so please add nothing
            real.
          </span>
        </p>
      )}
      {!data.uploadsOpen && (
        <p className="rounded-2xl bg-(--disc) p-4">Files cannot be added right now.</p>
      )}
      {data.resources.length === 0 && (
        <div className="s-card s-card--flat flex flex-col gap-2 p-6">
          <h2 className="s-h3">No files yet</h2>
          <p>What you add here appears on the course page, with its module.</p>
        </div>
      )}
      {[...byModule].map(([moduleId, files]) => (
        <section key={moduleId} className="flex flex-col gap-2">
          <h2 className="font-bold">
            {files[0]?.courseCode}, module {files[0]?.modulePosition}. {files[0]?.moduleTitle}
            {files[0]?.earlierVersion &&
              ` (version ${files[0].earlierVersion}, for earlier students)`}
          </h2>
          <ul className="s-card s-card--flat divide-line flex flex-col divide-y">
            {files.map((file) => (
              <FileRow
                key={file.id}
                file={file}
                percent={sending.get(file.id)}
                onRemove={() => {
                  setRemoving(file);
                }}
              />
            ))}
          </ul>
        </section>
      ))}
      {isAdding && (
        <AddDialog
          maxMegabytes={data.maxMegabytes}
          onStarted={(slot, file) => {
            setIsAdding(false);
            void send(slot, file);
          }}
          onClose={() => {
            setIsAdding(false);
          }}
        />
      )}
      {removing && (
        <RemoveDialog
          resource={removing}
          onRemoved={() => {
            setRemoving(undefined);
            toast({ kind: 'success', title: 'Taken away' });
            reload();
          }}
          onClose={() => {
            setRemoving(undefined);
          }}
        />
      )}
    </div>
  );
}
