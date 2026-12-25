import type { Scanning } from '@studio/shared';
import { ProgressRing } from '@studio/ui';
import { useEffect, useRef, useState } from 'react';
import { Picture } from '../../../../components/picture.tsx';
import { megabytes } from '../../../../lib/evidence.ts';

/** Files can be dropped anywhere on the page. This shows where they go (FR-EVD-001). */
export function Dropzone({
  isFirst,
  scanning,
  onFiles,
}: {
  scanning: Scanning;
  isFirst: boolean;
  onFiles: (files: Iterable<File>) => void;
}) {
  const [isOver, setIsOver] = useState(false);
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setIsOver(true);
    };
    const leave = (event: DragEvent) => {
      // It also leaves each part of the page on the way.
      if (event.relatedTarget === null) setIsOver(false);
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setIsOver(false);
      latest.current(event.dataTransfer?.files ?? []);
    };
    addEventListener('dragover', over);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragover', over);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
    };
  }, []);
  return (
    <div className="dropzone" data-over={isOver || undefined}>
      <Picture name="camera" size={110} />
      <h2 className="s-h3">{isFirst ? 'Nothing here yet' : 'Drop files here'}</h2>
      <p>
        {isFirst
          ? 'Your first photo from the field belongs here.'
          : scanning === 'safe_files'
            ? 'Photos, CSV, documents or slides'
            : 'Photos, CSV, R scripts, notes or slides'}
      </p>
    </div>
  );
}

export interface Sending {
  name: string;
  sent: number;
  size: number;
}

export function UploadCard({ name, sent, size }: Sending) {
  const percent = Math.min(100, Math.round((sent / size) * 100));
  return (
    <div className="s-card s-card--flat flex items-center gap-4 p-4">
      <ProgressRing label={`Sending ${name}`} value={percent} size={60}>
        <span className="text-sm">{percent}%</span>
      </ProgressRing>
      <div className="min-w-0">
        <p className="truncate font-bold">{name}</p>
        <p className="s-small s-muted">
          Uploading, {megabytes(sent)} of {megabytes(size)} MB
        </p>
      </div>
    </div>
  );
}
