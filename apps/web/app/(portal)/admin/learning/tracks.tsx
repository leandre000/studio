'use client';

import { Badge, Button, Dialog, StatusBadge, useToast } from '@studio/ui';
import { CircleCheck, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { countOf, dayInKigali } from '../../../../lib/courses.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import {
  getAuthored,
  getCompletion,
  retireTrack,
  startTrack,
  startTrackDraft,
  type AuthoredTrack,
} from '../../../../lib/learning.ts';

function RetireDialog({
  track,
  onRetired,
  onClose,
}: {
  track: AuthoredTrack;
  onRetired: () => void;
  onClose: () => void;
}) {
  const { pending, error, run } = useAction(async () => {
    await retireTrack(track.id);
    onRetired();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Take these lessons away?"
      description={`Staff no longer find ${track.title}. What they finished is kept, and you can publish it again with a new version.`}
      actions={
        <>
          <Button variant="danger" loading={pending} onClick={run}>
            Take them away
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Keep them
          </Button>
        </>
      }
    >
      <FormError>{error?.message}</FormError>
    </Dialog>
  );
}

function TrackCard({ track, onRetire }: { track: AuthoredTrack; onRetire: () => void }) {
  const router = useRouter();
  const { id, versions } = track;
  const title = track.title || 'Lessons without a title';
  const { pending, error, run } = useAction(async () => {
    router.push(`/admin/learning/${(await startTrackDraft(id)).id}`);
  });
  const hasDraft = versions.some(({ status }) => status === 'draft');
  const label = `Start version ${(versions[0]?.versionNo ?? 0) + 1}`;
  return (
    <li className="s-card s-card--flat flex flex-col gap-4 p-5">
      <h2 className="s-h3 break-words">{title}</h2>
      <ul className="divide-line divide-y">
        {versions.map(({ id: versionId, versionNo, status, lessons, publishedAt }) => (
          <li key={versionId} className="flex flex-wrap items-center justify-between gap-3 py-1">
            <LaterLink href={`/admin/learning/${versionId}`} className="staff-link">
              <span>
                <span className="sr-only">{title}, </span>Version {versionNo}
              </span>
              <span className="s-small s-muted font-normal">
                {countOf(lessons, 'lesson')}
                {publishedAt && `, published ${dayInKigali(publishedAt)}`}
              </span>
            </LaterLink>
            {status === 'draft' && <StatusBadge status="draft" />}
            {status === 'published' && (
              <Badge icon={<CircleCheck size={16} strokeWidth={1.75} aria-hidden />}>
                Staff see this
              </Badge>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {!hasDraft && (
          <Button loading={pending} aria-label={`${label}: ${title}`} onClick={run}>
            {label}
          </Button>
        )}
        {versions.some(({ status }) => status === 'published') && (
          <Button variant="ghost" aria-label={`Take away: ${title}`} onClick={onRetire}>
            Take away
          </Button>
        )}
      </div>
      <FormError>{error?.message}</FormError>
    </li>
  );
}

/** Only about mandatory lessons, and only when somebody asks: the audit log keeps it (FR-SLS-003). */
function Completion() {
  const { data, error } = useLoaded(getCompletion, '');
  if (!data) return <Waking error={error} />;
  const { tracks, people } = data;
  if (tracks.length === 0) return <p className="s-muted">No lessons are mandatory.</p>;
  return (
    <ul className="s-card s-card--flat divide-line divide-y">
      {people.map(({ id, fullName, done }) => {
        const left = tracks.filter((track) => !done.includes(track.id));
        return (
          <li key={id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
            <span className="font-bold break-words">{fullName}</span>
            {left.length === 0 ? (
              <span className="text-ok flex items-center gap-2">
                <CircleCheck size={18} strokeWidth={1.75} aria-hidden />
                Finished
              </span>
            ) : (
              <span className="s-muted break-words">
                Not yet: {left.map(({ title }) => title).join(', ')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Lessons for staff, written by course leads and administrators (FR-SLS-004). */
export function Tracks() {
  const router = useRouter();
  const toast = useToast();
  const [round, setRound] = useState(0);
  const [retiring, setRetiring] = useState<AuthoredTrack>();
  const [showsPeople, setShowsPeople] = useState(false);
  const { data, error } = useLoaded(getAuthored, '', round);
  const start = useAction(async () => {
    router.push(`/admin/learning/${(await startTrack()).id}`);
  });
  if (!data) return <Waking error={error} />;
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-[1_1_320px]">
          <h1 className="text-2xl leading-8 font-extrabold">Write lessons</h1>
          <p className="s-muted">For staff only. A change makes a new version.</p>
        </div>
        <LaterLink href="/ops/learn" className="s-btn s-btn--ghost">
          Learning Space
        </LaterLink>
        <Button
          variant="primary"
          loading={start.pending}
          icon={<Plus size={20} strokeWidth={2} aria-hidden />}
          onClick={start.run}
        >
          New lessons
        </Button>
      </header>
      <FormError>{start.error?.message}</FormError>
      {data.tracks.length === 0 && (
        <div className="s-card s-card--flat flex flex-col gap-1 p-6">
          <h2 className="s-h3">You have not written any yet</h2>
          <p>Lessons are short: a few lines, and perhaps a question to check what was read.</p>
        </div>
      )}
      <ul className="grid gap-5 lg:grid-cols-2">
        {data.tracks.map((track) => (
          <TrackCard
            key={track.id}
            track={track}
            onRetire={() => {
              setRetiring(track);
            }}
          />
        ))}
      </ul>
      <section className="flex flex-col items-start gap-3">
        <h2 className="s-h3">Who finished the mandatory lessons</h2>
        <p className="s-muted">
          Optional lessons and answers are never shown. That you looked is kept in the audit log.
        </p>
        {showsPeople ? (
          <div className="w-full">
            <Completion />
          </div>
        ) : (
          <Button
            onClick={() => {
              setShowsPeople(true);
            }}
          >
            Show the list
          </Button>
        )}
      </section>
      {retiring && (
        <RetireDialog
          track={retiring}
          onRetired={() => {
            setRetiring(undefined);
            toast({ kind: 'success', title: 'Taken away' });
            setRound((before) => before + 1);
          }}
          onClose={() => {
            setRetiring(undefined);
          }}
        />
      )}
    </div>
  );
}
