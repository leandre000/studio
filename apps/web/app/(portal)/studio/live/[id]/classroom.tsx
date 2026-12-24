'use client';

import { Button } from '@studio/ui';
import { CircleCheck, CloudOff } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { GhostLink } from '../../../../../components/form-parts.tsx';
import { OpenResource } from '../../../../../components/teaching-file.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { usePolled } from '../../../../../lib/hooks.ts';
import {
  getLiveView,
  isOver,
  joinSession,
  leaveSession,
  setDone,
  startAnswer,
  whenInKigali,
  type LiveFile,
  type LiveView,
} from '../../../../../lib/live.ts';
import { useChange } from '../../../../../components/use-change.ts';
import { ExerciseText } from './exercise-text.tsx';

const Answer = dynamic(async () => (await import('./answer.tsx')).Answer, { ssr: false });
const FollowSlides = dynamic(async () => (await import('./follow-slides.tsx')).FollowSlides);

/** Whoever shares may be shown at any moment, and has to know at once. */
const pace = (view: LiveView | undefined) => {
  if (view?.session.status !== 'live') return 10_000;
  return view.me?.sharing ? 1_500 : 3_000;
};

/** Opening the page is all it takes to join. It tries again with each answer until it is in. */
function useJoining(
  id: string,
  view: LiveView | undefined,
  isLeaving: boolean,
  reload: () => void,
) {
  const isJoining = useRef(false);
  useEffect(() => {
    if (view?.session.status !== 'live' || view.me || isLeaving || isJoining.current) return;
    isJoining.current = true;
    joinSession(id)
      .then(reload)
      .catch(() => undefined)
      .finally(() => {
        isJoining.current = false;
      });
  }, [id, view, isLeaving, reload]);
}

function Files({ files }: { files: LiveFile[] }) {
  if (files.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="s-h3">Files for this session</h2>
      <ul className="flex flex-col gap-2">
        {files.map((file) => (
          <li key={file.id} className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 break-words">{file.title}</span>
            <OpenResource resource={file} about="A file of this session" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function StartWriting({ exerciseId, onStarted }: { exerciseId: string; onStarted: () => void }) {
  const { pending, run } = useChange(onStarted);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="primary"
        loading={pending}
        onClick={() => {
          run(() => startAnswer(exerciseId));
        }}
      >
        Start writing
      </Button>
      <p className="s-small s-muted">Your answer becomes a section of your own workbook.</p>
    </div>
  );
}

/** Staff have no workbook. They work on paper or together, and say when they are done. */
function StaffDone({
  exercise,
  onChanged,
}: {
  exercise: NonNullable<LiveView['exercise']>;
  onChanged: () => void;
}) {
  const { pending, run } = useChange(onChanged);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant={exercise.done ? 'secondary' : 'primary'}
        aria-pressed={exercise.done}
        loading={pending}
        icon={<CircleCheck size={20} strokeWidth={1.75} aria-hidden />}
        onClick={() => {
          run(() => setDone(exercise.id, !exercise.done));
        }}
      >
        {exercise.done ? 'Done. Tap to go on' : 'I am done'}
      </Button>
      <p className="s-small s-muted">
        Work on paper, or together. Your host sees that you are here, and whether you are done.
      </p>
    </div>
  );
}

const OVER_FOR_STAFF = 'This session is over. The exercise and the files stay here.';
const WAITING: Record<LiveView['session']['status'], (when: string) => string> = {
  scheduled: (when) => `This session starts on ${when}. Keep this page open, and you are in.`,
  live: () => 'You are in. Your host has not opened an exercise yet.',
  ended: () => 'This session is over. What you wrote is in your workbook.',
  cancelled: () => 'This session was cancelled.',
};

/** `home` is the list that somebody comes from, and goes back to. */
export function Classroom({ id, home }: { id: string; home: string }) {
  const router = useRouter();
  const { data: view, error, reload } = usePolled(getLiveView, id, pace);
  const [isLeaving, setIsLeaving] = useState(false);
  useJoining(id, view, isLeaving, reload);
  if (!view || isOver(error)) {
    return (
      <div className="mx-auto max-w-[480px] px-5 py-14">
        <Waking error={error} />
      </div>
    );
  }
  const { session, me, exercise, slides, files } = view;
  const isLive = session.status === 'live';
  const leave = () => {
    setIsLeaving(true);
    // Without a connection, being away is noticed as well, and nothing is sent any more.
    void leaveSession(id)
      .catch(() => undefined)
      .finally(() => {
        router.push(home);
      });
  };
  const answer = exercise?.answer;
  const waiting =
    session.classOf || session.status !== 'ended' ? WAITING[session.status] : () => OVER_FOR_STAFF;
  const says = isLive && (exercise ?? slides) ? undefined : waiting;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col gap-6 px-5 pt-5 pb-10">
      <header className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl leading-8 font-extrabold break-words">{session.title}</h1>
          <p className="s-small s-muted">With {session.hostName}</p>
        </div>
        {isLive ? (
          <Button variant="ghost" loading={isLeaving} onClick={leave}>
            Leave
          </Button>
        ) : (
          <GhostLink href={home}>All sessions</GhostLink>
        )}
      </header>
      {error && (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-(--disc) p-4">
          <CloudOff size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />
          The class is out of reach. Go on writing: it stays on this device.
        </p>
      )}
      {says && (
        <p role="status" className="bubble bubble--plain">
          {says(whenInKigali(session.startsAt))}
        </p>
      )}
      {slides && <FollowSlides host={slides} />}
      {exercise &&
        (answer && session.classOf ? (
          <Answer
            key={answer.sectionId}
            sessionId={id}
            course={session.classOf.courseCode}
            exercise={exercise}
            answer={answer}
            // Nothing is sent while leaving, even before the studio knows.
            me={isLive && !isLeaving ? me : null}
            onChanged={reload}
          />
        ) : (
          <section className="flex flex-col gap-4">
            <ExerciseText exercise={exercise} />
            {isLive &&
              me &&
              exercise.closedAt === null &&
              (session.classOf ? (
                <StartWriting exerciseId={exercise.id} onStarted={reload} />
              ) : (
                <StaffDone exercise={exercise} onChanged={reload} />
              ))}
          </section>
        ))}
      <Files files={files} />
    </div>
  );
}
