import type { PaperStatus } from '@studio/shared';
import { Button, Dialog, StatusBadge, type WorkStatus } from '@studio/ui';
import { FileCheck, Sprout } from 'lucide-react';
import { useState } from 'react';
import { CopyLink } from '../../../../components/copy-link.tsx';
import { DownloadPdf } from '../../../../components/download-pdf.tsx';
import { FormError } from '../../../../components/form-parts.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import {
  ADOPTION_NAMES,
  publishPaper,
  takeBackPaper,
  wholeDay,
  type MyPaper,
} from '../../../../lib/publishing.ts';

const STATES: Partial<Record<PaperStatus, { look: WorkStatus; label: string }>> = {
  rendering: { look: 'under_review', label: 'Being prepared' },
  pending_approval: { look: 'under_review', label: 'With your course lead' },
  returned: { look: 'revision_needed', label: 'Needs a change' },
  approved: { look: 'verified', label: 'Approved' },
  published: { look: 'verified', label: 'Published' },
};

function lineOf(paper: MyPaper): string {
  switch (paper.status) {
    case 'returned':
      return 'Make the change in your workbook, then put the paper together again.';
    case 'approved':
      return `Approved${paper.approvedBy ? ` by ${paper.approvedBy}` : ''}. Only you can read it so far.`;
    case 'published': {
      const day = paper.publishedAt ? `Published ${wholeDay(paper.publishedAt)}. ` : '';
      return `${day}${
        paper.visibility === 'link'
          ? 'Anyone with the link can read it.'
          : 'Everyone who sees your portfolio can read it, and so can the funders of RCIL.'
      }`;
    }
    default:
      return `Sent ${wholeDay(paper.sentAt)}. You will hear from us once it is checked.`;
  }
}

function TakeBackDialog({
  paper,
  onDone,
  onClose,
}: {
  paper: MyPaper;
  onDone: () => void;
  onClose: () => void;
}) {
  const isPublic = paper.status === 'published';
  const { pending, error, run } = useAction(async () => {
    // Approval stays, so it can be shared again. What was only sent in is thrown away.
    if (isPublic) {
      await publishPaper(paper.id, {
        visibility: 'private',
        keepAnonymisedCopy: paper.keepAnonymisedCopy,
      });
    } else await takeBackPaper(paper.id);
    onDone();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={isPublic ? 'Stop sharing this paper?' : 'Take this paper back?'}
      description={
        isPublic
          ? 'Its link stops working at once. It stays approved, so you can share it again with a new link.'
          : 'Your course lead no longer sees it. Your workbook and evidence stay as they are.'
      }
      actions={
        <>
          <Button variant="danger" loading={pending} onClick={run}>
            {isPublic ? 'Stop sharing' : 'Take it back'}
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

export function PaperRow({
  paper,
  onChoose,
  onMakeAgain,
  onChanged,
}: {
  paper: MyPaper;
  onChoose: () => void;
  onMakeAgain: () => void;
  onChanged: () => void;
}) {
  const [isLeaving, setIsLeaving] = useState(false);
  const { id, title, status, path, changeRequest, adoptions } = paper;
  const state = STATES[status];
  return (
    <li className="s-card flex flex-col gap-5 p-6">
      <div className="flex items-start gap-4">
        <FileCheck
          size={32}
          strokeWidth={1.75}
          aria-hidden
          className="text-link mt-1 hidden shrink-0 sm:block"
        />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <h3 className="s-h3 max-w-full break-words">{title}</h3>
          {state && <StatusBadge status={state.look}>{state.label}</StatusBadge>}
          <p className="s-muted">{lineOf(paper)}</p>
          {adoptions.map((adoption) => (
            <p key={adoption.id} className="flex items-start gap-2 font-semibold">
              <Sprout size={20} strokeWidth={1.75} aria-hidden className="text-link shrink-0" />
              <span className="min-w-0 break-words">
                RCIL uses your work: {adoption.title} ({ADOPTION_NAMES[adoption.kind].toLowerCase()}
                )
              </span>
            </p>
          ))}
          {status === 'returned' && changeRequest && (
            <blockquote className="w-full rounded-2xl bg-(--disc) p-4 break-words whitespace-pre-wrap">
              {changeRequest}
            </blockquote>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        {status === 'returned' && (
          <Button variant="primary" onClick={onMakeAgain}>
            Put it together again
          </Button>
        )}
        {status === 'approved' && (
          <Button variant="primary" onClick={onChoose}>
            Choose who can read it
          </Button>
        )}
        {path && (
          <>
            <CopyLink path={path} about={title} />
            <LaterLink href={path} className="s-btn s-btn--secondary">
              Open the page
            </LaterLink>
          </>
        )}
        {status !== 'rendering' && <DownloadPdf at={`/publications/${id}`} />}
        {status === 'published' && (
          <Button variant="ghost" onClick={onChoose}>
            Change who can read it
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => {
            setIsLeaving(true);
          }}
        >
          {status === 'published' ? 'Stop sharing' : 'Take it back'}
        </Button>
      </div>
      {isLeaving && (
        <TakeBackDialog
          paper={paper}
          onDone={() => {
            setIsLeaving(false);
            onChanged();
          }}
          onClose={() => {
            setIsLeaving(false);
          }}
        />
      )}
    </li>
  );
}
