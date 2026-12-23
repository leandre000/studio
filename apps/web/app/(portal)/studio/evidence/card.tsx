import type { ArtifactStatus, FileType } from '@studio/shared';
import { Badge, Button, StatusBadge } from '@studio/ui';
import {
  CircleAlert,
  FileArchive,
  FileText,
  LoaderCircle,
  Presentation,
  Sheet,
  type LucideIcon,
} from 'lucide-react';
import { createElement, useState } from 'react';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { captionOf, REJECTED, type Evidence } from '../../../../lib/evidence.ts';

const ICONS = new Map<FileType, LucideIcon>([
  ['xlsx', Sheet],
  ['pptx', Presentation],
  ['zip', FileArchive],
]);

function Preview({ evidence: { preview, pictureUrl, current } }: { evidence: Evidence }) {
  if (preview?.kind === 'picture' && pictureUrl) {
    // The title below says what it is.
    return <img src={pictureUrl} alt="" className="size-full object-cover" loading="lazy" />;
  }
  if (preview?.kind === 'table') {
    return (
      <table className="evidence-table">
        <thead>
          <tr>
            {preview.header.map((cell, index) => (
              <th key={index}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {preview.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (preview?.kind === 'text') return <p className="p-5 whitespace-pre-wrap">{preview.start}</p>;
  return (
    <span className="s-muted flex size-full items-center justify-center">
      {createElement(ICONS.get(current.fileType) ?? FileText, { size: 64, strokeWidth: 1.25 })}
    </span>
  );
}

const hasBadge = (status: ArtifactStatus) => status !== 'uploading' && status !== 'quarantined';

function State({ evidence, isSending }: { evidence: Evidence; isSending: boolean }) {
  const { status, current, next, verifiedVersion } = evidence;
  const newest = next ?? current;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {hasBadge(status) && <StatusBadge status={status} />}
      {verifiedVersion !== null && status !== 'verified' && (
        <span className="s-small s-muted">Version {verifiedVersion} stays verified</span>
      )}
      {newest.state === 'checking' && (
        <Badge icon={<LoaderCircle size={16} className="s-spinner" aria-hidden />}>
          Checking the file
        </Badge>
      )}
      {newest.state === 'uploading' && !isSending && (
        <Badge icon={<CircleAlert size={16} aria-hidden />}>Upload not finished</Badge>
      )}
      {newest.state === 'rejected' && (
        <Badge icon={<CircleAlert size={16} aria-hidden />}>File not accepted</Badge>
      )}
    </span>
  );
}

export function EvidenceCard({
  evidence,
  isSending,
  onOpen,
}: {
  evidence: Evidence;
  isSending: boolean;
  onOpen: () => void;
}) {
  const { title, status, current, next, preview, pictureUrl } = evidence;
  const { dataSaver } = usePortalSession().session.appearance;
  const [isAsked, setIsAsked] = useState(false);
  const isPhotoWaiting = dataSaver && !isAsked && preview?.kind === 'picture' && pictureUrl;
  const reason = (next ?? current).rejectedReason;
  return (
    <article
      className="s-card s-card--lifted evidence-card"
      data-status={status}
      data-wide={preview?.kind === 'picture' || undefined}
    >
      {isPhotoWaiting ? (
        <div className="evidence-card__preview grid place-items-center">
          {/* Above the part of the card that opens it. */}
          <span className="relative z-1">
            <Button
              onClick={() => {
                setIsAsked(true);
              }}
            >
              Show photo<span className="sr-only"> of {title}</span>
            </Button>
          </span>
        </div>
      ) : (
        <div className="evidence-card__preview" aria-hidden>
          <Preview evidence={evidence} />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 px-5 pt-4 pb-5">
        <h2 className="s-h3">
          <button type="button" className="evidence-card__open" onClick={onOpen}>
            {title}
          </button>
        </h2>
        <p className="s-small s-muted flex-1">{reason ? REJECTED[reason] : captionOf(evidence)}</p>
        <State evidence={evidence} isSending={isSending} />
      </div>
    </article>
  );
}
