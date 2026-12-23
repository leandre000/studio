'use client';

import { Button } from '@studio/ui';
import { CloudOff } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MainLink } from '../../../../components/form-parts.tsx';
import { ProgressBar } from '../../../../components/class-progress.tsx';
import { usePolled } from '../../../../lib/hooks.ts';
import { getProjection, isOver, linkToSlides, type Projection } from '../../../../lib/live.ts';

const LiveText = dynamic(
  async () => (await import('../../../(portal)/studio/workbook/[id]/editor.tsx')).LiveText,
  { ssr: false },
);
const Slide = dynamic(async () => (await import('../../../../components/pdf-viewer.tsx')).Slide, {
  ssr: false,
});

const LOOK_AGAIN_MS = 750;
const pace = () => LOOK_AGAIN_MS;

/** Nobody touches this computer during a class, so its screen must not turn itself off. */
function useStaysOn() {
  useEffect(() => {
    const stayOn = () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').catch(() => undefined);
    };
    stayOn();
    document.addEventListener('visibilitychange', stayOn);
    return () => {
      document.removeEventListener('visibilitychange', stayOn);
    };
  }, []);
}

function FullScreen() {
  const [isOffered, setIsOffered] = useState(false);
  useEffect(() => {
    const look = () => {
      setIsOffered(document.fullscreenEnabled && !document.fullscreenElement);
    };
    look();
    document.addEventListener('fullscreenchange', look);
    return () => {
      document.removeEventListener('fullscreenchange', look);
    };
  }, []);
  if (!isOffered) return null;
  return (
    <Button
      onClick={() => {
        document.documentElement.requestFullscreen().catch(() => undefined);
      }}
    >
      Fill the screen
    </Button>
  );
}

/** The words of whoever is shown. The end stays in view, as that is where most people write. */
function Shared({ text }: { text: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const showEnd = useCallback(() => {
    frame.current?.scrollTo({ top: frame.current.scrollHeight });
  }, []);
  return (
    <div ref={frame} className="projection__text">
      <LiveText text={text} onShown={showEnd} />
    </div>
  );
}

function whoShares({ spotlight }: Projection): string | undefined {
  if (!spotlight) return undefined;
  return `${spotlight.firstName ?? `Participant ${spotlight.number}`} is sharing`;
}

function Content({ id, now }: { id: string; now: Projection }) {
  const linkTo = useCallback((resourceId: string) => linkToSlides(id, resourceId), [id]);
  const { show, spotlight, slides, exercise } = now;
  if (show === 'slides' && slides) {
    return (
      <div className="projection__slide">
        <Slide id={slides.id} number={slides.page} linkTo={linkTo} />
      </div>
    );
  }
  if (show === 'spotlight' && spotlight) {
    return (
      <>
        {exercise && <h2 className="projection__exercise">{exercise.title}</h2>}
        {spotlight.contentMd ? (
          <Shared text={spotlight.contentMd} />
        ) : (
          <p className="projection__quiet">The first words are on their way.</p>
        )}
      </>
    );
  }
  if (show === 'summary' && exercise) {
    return (
      <>
        <h2 className="projection__big">{exercise.title}</h2>
        <p className="projection__prompt">{exercise.prompt}</p>
        <ProgressBar counts={exercise.counts} />
      </>
    );
  }
  // Blank, but not broken.
  return null;
}

/** For the wall of a classroom: dark, large, and without anything private (FR-LIV-003, 004). */
export function ClassScreen({ id }: { id: string }) {
  const { data: now, error } = usePolled(getProjection, id, pace);
  useStaysOn();
  const isOff = isOver(error) || now?.status === 'ended' || now?.status === 'cancelled';
  const who = now && whoShares(now);
  return (
    <main data-theme="dark" className="projection">
      {isOff ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <h1 className="projection__big">
            {now?.status === 'ended' ? 'This session is over' : 'This screen is off'}
          </h1>
          <MainLink href="/live">Type a new code</MainLink>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-x-10 gap-y-3">
            <h1 className="mr-auto min-w-0 break-words">{now?.title ?? 'Class screen'}</h1>
            {who && (
              <p role="status" className="flex items-center gap-4">
                <span aria-hidden className="projection__dot" />
                {who}
              </p>
            )}
            <FullScreen />
          </header>
          <div className="projection__content">{now && <Content id={id} now={now} />}</div>
          {error && (
            <p role="status" className="flex items-center gap-3">
              <CloudOff size={28} strokeWidth={1.75} aria-hidden />
              {now ? 'The connection is weak. Trying again...' : 'Connecting...'}
            </p>
          )}
        </>
      )}
    </main>
  );
}
