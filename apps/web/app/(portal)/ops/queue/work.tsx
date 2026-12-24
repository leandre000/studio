import { Button, StatusBadge } from '@studio/ui';
import { Download } from 'lucide-react';
import { EvidencePreview } from '../../../../components/evidence-preview.tsx';
import { FormError } from '../../../../components/form-parts.tsx';
import { Messages } from '../../../../components/messages.tsx';
import { useReadAbout } from '../../../../components/news.tsx';
import { captionOf, downloadEvidence } from '../../../../lib/evidence.ts';
import { useAction } from '../../../../lib/hooks.ts';
import { firstNameOf, momentInKigali, type Review } from '../../../../lib/review.ts';
import { useQueueSource } from './source.ts';

function DownloadVersion({ id, versionNo }: { id: string; versionNo: number }) {
  const { pending, error, run } = useAction(() => downloadEvidence(id, versionNo));
  return (
    <>
      <Button
        loading={pending}
        icon={<Download size={20} strokeWidth={1.75} aria-hidden />}
        onClick={run}
      >
        Download version {versionNo}
      </Button>
      <FormError>{error?.message}</FormError>
    </>
  );
}

/** What the student sent, and what was said about it. */
export function Work({ review }: { review: Review }) {
  const { artifact, student, note, versionNo, submittedAt, status, messages } = review;
  const { practice } = useQueueSource();
  useReadAbout({ artifactId: artifact.id }, !practice);
  const older = artifact.versions.filter(
    (version) => version.state === 'ready' && version.versionNo < versionNo,
  );
  return (
    <section aria-label="The work" className="queue__work">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-[1_1_280px]">
          <h2 className="s-h2 break-words">{review.title}</h2>
          <p className="s-muted">
            {student.fullName}, sent {momentInKigali(submittedAt)}. Version {versionNo}.
          </p>
        </div>
        {status !== 'uploading' && status !== 'quarantined' && <StatusBadge status={status} />}
      </header>
      <div
        className="evidence-card__preview queue__preview"
        role="img"
        aria-label={`Start of ${artifact.current.fileName}`}
      >
        <EvidencePreview evidence={artifact} />
      </div>
      <p className="s-small s-muted">
        {artifact.current.fileName}. {captionOf(artifact)}
      </p>
      {!practice && (
        <div className="flex flex-wrap items-center gap-3">
          <DownloadVersion id={artifact.id} versionNo={versionNo} />
          {older.map((version) => (
            <DownloadVersion
              key={version.versionNo}
              id={artifact.id}
              versionNo={version.versionNo}
            />
          ))}
        </div>
      )}
      {artifact.description && (
        <div className="s-card s-card--flat p-5">
          <h3 className="font-bold">About this evidence</h3>
          <p className="break-words whitespace-pre-wrap">{artifact.description}</p>
        </div>
      )}
      {note && (
        <div className="s-card s-card--flat p-5">
          <h3 className="font-bold">Note from {firstNameOf(student.fullName)}</h3>
          <p className="break-words whitespace-pre-wrap">{note}</p>
        </div>
      )}
      {messages.length > 0 && (
        <section className="flex flex-col gap-4">
          <h3 className="font-bold">So far</h3>
          <Messages messages={messages} student={student.fullName} />
        </section>
      )}
    </section>
  );
}
