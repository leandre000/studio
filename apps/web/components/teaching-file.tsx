'use client';

import { opensHere } from '@studio/shared';
import { Button, useToast } from '@studio/ui';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { useAction } from '../lib/hooks.ts';
import { linkToResource, type Resource } from '../lib/resources.ts';

type File = Pick<Resource, 'id' | 'title' | 'fileType'>;

// The PDF reader is large, so it loads when somebody opens a file.
const PdfViewer = dynamic(async () => (await import('./pdf-viewer.tsx')).PdfViewer);

export function DownloadResource({ resource }: { resource: Pick<File, 'id' | 'title'> }) {
  const toast = useToast();
  const { pending, error, run } = useAction(async () => {
    location.assign(await linkToResource(resource.id));
  });
  useEffect(() => {
    if (error) toast({ kind: 'problem', title: 'Not downloaded', detail: error.message });
  }, [error, toast]);
  return (
    <Button loading={pending} aria-label={`Download ${resource.title}`} onClick={run}>
      Download
    </Button>
  );
}

/** Opens a file here if a page can show it, and saves it otherwise. */
export function OpenResource({ resource, about }: { resource: File; about: string }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!opensHere(resource.fileType)) return <DownloadResource resource={resource} />;
  return (
    <>
      <Button
        aria-label={`Open ${resource.title}`}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        Open
      </Button>
      {isOpen && (
        <PdfViewer
          resource={resource}
          about={about}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}
