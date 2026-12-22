'use client';

import { Button, Dialog } from '@studio/ui';
import { History } from 'lucide-react';
import { useCallback, useState } from 'react';
import { FormError } from '../../../../../components/form-parts.tsx';
import { countOf } from '../../../../../lib/courses.ts';
import { useLoaded } from '../../../../../lib/hooks.ts';
import { getVersion, getVersions } from '../../../../../lib/workbook.ts';
import { ReadOnly } from './editor.tsx';

const WHEN = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

interface Place {
  workbookId: string;
  sectionId: string;
}

function VersionList({
  workbookId,
  sectionId,
  chosen,
  onChoose,
}: Place & { chosen: string | undefined; onChoose: (id: string) => void }) {
  const load = useCallback((id: string) => getVersions(workbookId, id), [workbookId]);
  const { data, error } = useLoaded(load, sectionId);
  if (error) return <FormError>{error.message}</FormError>;
  if (!data) return <p role="status">Looking for earlier versions</p>;
  if (data.versions.length === 0) return <p>Earlier versions appear here once you have written.</p>;
  return (
    <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto" tabIndex={-1}>
      {data.versions.map(({ id, createdAt, wordCount }) => (
        <li key={id}>
          <button
            type="button"
            className="rail-link w-full justify-between"
            aria-current={id === chosen ? 'true' : undefined}
            onClick={() => {
              onChoose(id);
            }}
          >
            <span>{WHEN.format(new Date(createdAt))}</span>
            <span className="s-small">{countOf(wordCount, 'word')}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Preview({ workbookId, sectionId, versionId }: Place & { versionId: string }) {
  const load = useCallback(
    (id: string) => getVersion(workbookId, sectionId, id),
    [workbookId, sectionId],
  );
  const { data, error } = useLoaded(load, versionId);
  if (error) return <FormError>{error.message}</FormError>;
  return (
    <section
      aria-label="What it said"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the keyboard has to scroll it
      tabIndex={0}
      className="border-line max-h-60 overflow-y-auto rounded-2xl border p-4"
    >
      {data && <ReadOnly key={data.id} label="Earlier version" text={data.contentMd} />}
    </section>
  );
}

/** Earlier versions of a section, to read or to bring back (FR-WBK-003). */
export function Versions({
  onRestore,
  ...place
}: Place & { onRestore: (contentMd: string) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState<string>();
  const restore = async (id: string) => {
    try {
      const { contentMd } = await getVersion(place.workbookId, place.sectionId, id);
      onRestore(contentMd);
      setIsOpen(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Try again.');
    }
  };
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        setChosen(undefined);
        setError(undefined);
      }}
      trigger={
        <Button variant="ghost" icon={<History size={20} strokeWidth={1.75} aria-hidden />}>
          Earlier versions
        </Button>
      }
      title="Earlier versions"
      description="Bring one back whenever you like. What you have now is kept as a version too."
      actions={
        <Button
          variant="primary"
          disabledReason={chosen ? undefined : 'Choose a version first'}
          onClick={() => {
            if (chosen) void restore(chosen);
          }}
        >
          Bring this version back
        </Button>
      }
    >
      <VersionList {...place} chosen={chosen} onChoose={setChosen} />
      {chosen && <Preview {...place} versionId={chosen} />}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
