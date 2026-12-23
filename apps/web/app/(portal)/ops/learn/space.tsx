'use client';

import { can } from '@studio/shared';
import { Badge, ProgressRing } from '@studio/ui';
import { Flag, Lock } from 'lucide-react';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Picture } from '../../../../components/picture.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { Scene } from '../../../../components/scene.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getTracks, type TrackCard } from '../../../../lib/learning.ts';
import { LiveTraining } from './training.tsx';

const PICTURES = ['copy', 'drafts'] as const;

/** Mandatory ones come first. Of those, the first that is not finished is the main action. */
const nextOf = (tracks: readonly TrackCard[]): TrackCard | undefined =>
  tracks.find(({ mandatory, done, lessons }) => mandatory && done < lessons) ??
  tracks.find(({ done, lessons }) => done > 0 && done < lessons);

function Card({
  track,
  picture,
  isNext,
}: {
  track: TrackCard;
  picture: 'shield' | (typeof PICTURES)[number];
  isNext: boolean;
}) {
  const { id, title, summary, skills, mandatory, lessons, done } = track;
  const action = done === 0 ? 'Start' : done < lessons ? 'Continue' : 'Open again';
  return (
    <li className="s-card s-card--flat flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-4">
        <Picture name={picture} size={72} />
        <ProgressRing
          label={`${title}, lessons finished`}
          value={done}
          max={lessons}
          valueText={`${done} of ${lessons}`}
          size={72}
        >
          <span className="font-mono text-sm">
            {done}/{lessons}
          </span>
        </ProgressRing>
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <h2 className="s-h3 break-words">{title}</h2>
        <p className="break-words">{summary}</p>
        {skills.length > 0 && <p className="s-small s-muted break-words">{skills.join(', ')}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LaterLink
          href={`/ops/learn/${id}`}
          aria-label={`${action}: ${title}`}
          className={`s-btn ${isNext ? 's-btn--primary' : 's-btn--secondary'}`}
        >
          {action}
        </LaterLink>
        {mandatory && (
          <Badge icon={<Flag size={16} strokeWidth={1.75} aria-hidden />}>Mandatory</Badge>
        )}
      </div>
    </li>
  );
}

/** Lessons for staff, and a place to practise (FR-SLS-001, FR-SLS-002). */
export function LearningSpace() {
  const { roles } = usePortalSession().session;
  const { data, error } = useLoaded(getTracks, '');
  if (!data) return <Waking error={error} />;
  const next = nextOf(data.tracks);
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="flex-1 text-2xl leading-8 font-extrabold">Learning Space</h1>
        {can(roles, 'learning.author') && (
          <LaterLink href="/admin/learning" className="s-btn s-btn--ghost">
            Write lessons
          </LaterLink>
        )}
      </header>
      <p className="flex items-start gap-3">
        <Lock size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-(--link)" />
        Staff only. Your answers and your progress in optional lessons are visible to you alone.
      </p>
      <LiveTraining />
      {data.tracks.length === 0 && (
        <div className="s-card s-card--flat flex flex-col gap-1 p-6">
          <h2 className="s-h3">No lessons yet</h2>
          <p>Short lessons for staff appear here once somebody publishes them.</p>
        </div>
      )}
      <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {data.tracks.map((track, index) => (
          <Card
            key={track.id}
            track={track}
            picture={track.mandatory ? 'shield' : (PICTURES[index % 2] ?? 'copy')}
            isNext={track === next}
          />
        ))}
      </ul>
      <section className="bg-sky relative overflow-hidden rounded-[28px] p-5 pb-36 md:p-8 md:pb-24">
        <Scene className="absolute inset-x-0 bottom-0 h-[200px] w-full" />
        <div className="s-card relative flex max-w-[480px] flex-col items-start gap-3 p-6">
          <h2 className="s-h3">Practise on made-up work</h2>
          <p>Verify, ask for changes, get it wrong. None of it reaches a real student.</p>
          <LaterLink href="/ops/learn/sandbox" className="s-btn s-btn--secondary">
            Open the practice queue
          </LaterLink>
        </div>
      </section>
    </div>
  );
}
