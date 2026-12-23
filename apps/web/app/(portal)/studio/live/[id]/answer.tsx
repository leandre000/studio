import { countWords, type CourseCode } from '@studio/shared';
import { Button } from '@studio/ui';
import { CircleCheck } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GhostLink } from '../../../../../components/form-parts.tsx';
import { SectionState, useSync } from '../../../../../components/save-indicator.tsx';
import { useChange } from '../../../../../components/use-change.ts';
import { Waking } from '../../../../../components/waking.tsx';
import { countOf } from '../../../../../lib/courses.ts';
import { deviceDrafts } from '../../../../../lib/drafts.ts';
import { FrameSender } from '../../../../../lib/frame-sender.ts';
import { useLoaded } from '../../../../../lib/hooks.ts';
import {
  sendState,
  setDone,
  stopSharing,
  type Exercise,
  type LiveView,
} from '../../../../../lib/live.ts';
import type { SectionSync } from '../../../../../lib/section-sync.ts';
import { makeSync } from '../../../../../lib/sync-online.ts';
import { getWorkbook } from '../../../../../lib/workbook.ts';
import { Editor } from '../../workbook/[id]/editor.tsx';
import { ExerciseText } from './exercise-text.tsx';
import { Sharing } from './sharing.tsx';

const Conflict = dynamic(async () => (await import('../../workbook/[id]/conflict.tsx')).Conflict);

interface AnswerPlace {
  workbookId: string;
  sectionId: string;
}

interface Props {
  sessionId: string;
  course: CourseCode;
  exercise: Exercise & { done: boolean };
  answer: AnswerPlace;
  /** Null once nothing of this may leave for the class any more. */
  me: LiveView['me'];
  onChanged: () => void;
}

const NO_COMMENTS: [] = [];
const nothing = () => undefined;
const STOP_AGAIN_MS = 3_000;

/** Asks until the studio has heard it. From here, nothing is sent any more in any case. */
async function stopForSure(sessionId: string): Promise<void> {
  try {
    await stopSharing(sessionId);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, STOP_AGAIN_MS));
    await stopForSure(sessionId);
  }
}

/** Both ids, as one key. */
const load = async (place: string) => {
  const [workbookId = '', sectionId = ''] = place.split('/');
  const { sections } = await getWorkbook(workbookId);
  const section = sections.find(({ id }) => id === sectionId);
  if (!section) return null;
  return makeSync(workbookId, section, await deviceDrafts.read(sectionId).catch(nothing));
};

/** The answer to an exercise: a section of the student's own workbook (FR-LIV-006). */
export function Answer(props: Props) {
  const { workbookId, sectionId } = props.answer;
  const { data: sync, error } = useLoaded(load, `${workbookId}/${sectionId}`);
  if (sync === undefined) return <Waking error={error} />;
  if (sync === null) return <p>The section with your answer is gone from your workbook.</p>;
  return <WritingAnswer {...props} sync={sync} />;
}

function WritingAnswer({
  sessionId,
  course,
  exercise,
  answer,
  me,
  onChanged,
  sync,
}: Props & { sync: SectionSync }) {
  const { edition, theirs } = useSync(sync);
  // Read again only when the text was replaced, not on every key.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `edition` says when
  const text = useMemo(() => sync.text, [sync, edition]);
  const [count, setCount] = useState(() => countWords(sync.text));
  const [isStopping, setIsStopping] = useState(false);
  const { pending, run } = useChange(onChanged);
  const [sender] = useState(
    () =>
      new FrameSender(
        (words) => sendState(sessionId, words),
        () => sync.text,
      ),
  );

  useEffect(() => {
    const save = () => void sync.flush();
    save();
    addEventListener('online', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      removeEventListener('online', save);
      document.removeEventListener('visibilitychange', save);
      save();
      sync.stop();
    };
  }, [sync]);

  const isShown = me?.shown === true && !isStopping;
  useEffect(() => {
    if (!isShown) return;
    sender.start();
    return () => {
      sender.stop();
    };
  }, [sender, isShown]);
  useEffect(() => {
    // The text was replaced by something other than typing.
    sender.changed();
  }, [sender, edition]);

  const onChange = useCallback(
    (markdown: string, words: string) => {
      sync.change(markdown);
      sender.changed();
      setCount(countWords(words));
    },
    [sync, sender],
  );
  const stop = () => {
    sender.stop();
    setIsStopping(true);
    void stopForSure(sessionId).then(() => {
      onChanged();
      setIsStopping(false);
    });
  };

  const sharing = me && (
    <Sharing
      sessionId={sessionId}
      me={isStopping ? { ...me, sharing: false, shown: false } : me}
      onStarted={onChanged}
      onStop={stop}
    />
  );
  const isOpen = exercise.closedAt === null && me !== null;
  return (
    <section className="flex flex-col gap-5">
      {me?.sharing && !isStopping && sharing}
      <ExerciseText exercise={exercise} />
      <div className="answer">
        <Editor
          key={edition}
          label="Your answer"
          text={text}
          course={course}
          onChange={onChange}
          threads={NO_COMMENTS}
          openId={undefined}
          onOpen={nothing}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <SectionState sync={sync} />
        <p className="s-small s-muted tabular-nums">{countOf(count, 'word')}</p>
      </div>
      {isOpen && (
        <div>
          <Button
            aria-pressed={exercise.done}
            loading={pending}
            icon={<CircleCheck size={20} strokeWidth={1.75} aria-hidden />}
            onClick={() => {
              run(async () => {
                await sync.flush();
                await setDone(exercise.id, !exercise.done);
              });
            }}
          >
            {exercise.done ? 'Done. Tap to go on writing' : 'I am done'}
          </Button>
        </div>
      )}
      {!(me?.sharing && !isStopping) && sharing}
      {!me && (
        <GhostLink href={`/studio/workbook/${answer.workbookId}`}>Open your workbook</GhostLink>
      )}
      {theirs !== undefined && (
        <Conflict
          mine={sync.text}
          theirs={theirs}
          onChoose={(whose) => {
            sync.choose(whose);
            setCount(countWords(sync.text));
          }}
        />
      )}
    </section>
  );
}
