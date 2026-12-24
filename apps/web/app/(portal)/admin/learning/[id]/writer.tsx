'use client';

import type { TrackContent, TrackLesson } from '@studio/shared';
import { Button, StatusBadge } from '@studio/ui';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { LaterLink } from '../../../../../components/later-link.tsx';
import { SaveIndicator } from '../../../../../components/save-indicator.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { DraftSaver } from '../../../../../lib/draft-saver.ts';
import { useWatched } from '../../../../../lib/hooks.ts';
import { getTrackVersion, saveTrack, type TrackVersion } from '../../../../../lib/learning.ts';
import { DiscardDialog, PublishDialog } from './dialogs.tsx';
import { LessonForm, TrackForm } from './forms.tsx';
import { LessonOutline } from './outline.tsx';

// Without something to show meanwhile, the page before would stay, and take what is typed.
const ReadOnly = dynamic(
  async () => (await import('../../../studio/workbook/[id]/editor.tsx')).ReadOnly,
  { loading: () => <p className="s-muted">One moment...</p> },
);

function Writer({ version, reload }: { version: TrackVersion; reload: () => void }) {
  const [content, setContent] = useState(version.content);
  const [saver] = useState(
    () =>
      new DraftSaver<TrackContent>(version.revision, content, (revision, latest) =>
        saveTrack(version.id, revision, latest),
      ),
  );
  const state = useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);
  const [openId, setOpenId] = useState<string>();
  const [dialog, setDialog] = useState<'publish' | 'discard'>();

  useEffect(
    () => () => {
      void saver.flush();
    },
    [saver],
  );
  const isSafe = state.status === 'saved';
  useEffect(() => {
    if (isSafe) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    addEventListener('beforeunload', ask);
    return () => {
      removeEventListener('beforeunload', ask);
    };
  }, [isSafe]);

  const change = (next: TrackContent) => {
    setContent(next);
    saver.change(next);
  };
  const changeLesson = (id: string, changed: Partial<TrackLesson>) => {
    const next = {
      ...content,
      lessons: content.lessons.map((lesson) =>
        lesson.id === id ? { ...lesson, ...changed } : lesson,
      ),
    };
    change(next);
  };
  const at = content.lessons.findIndex(({ id }) => id === openId);
  const lesson = content.lessons[at];
  const close = () => {
    setDialog(undefined);
  };

  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex-[1_1_320px] text-2xl leading-8 font-extrabold break-words">
          {content.title || 'New lessons'}, version {version.versionNo}
        </h1>
        <Button
          variant="primary"
          onClick={() => {
            setDialog('publish');
          }}
        >
          Publish version {version.versionNo}
        </Button>
      </header>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusBadge status="draft" />
        <p className="flex-[1_1_320px]">Staff see it once you publish it. Students never do.</p>
        <SaveIndicator state={state} />
      </div>
      {state.status === 'conflict' && (
        <div role="alert" className="flex flex-wrap items-center gap-4 rounded-2xl bg-(--disc) p-4">
          <p className="flex-[1_1_320px]">
            These lessons were changed somewhere else while you had them open, so what you do here
            is no longer saved. Open them again to go on with those changes.
          </p>
          <Button
            onClick={() => {
              location.reload();
            }}
          >
            Open them again
          </Button>
        </div>
      )}
      <div className="builder">
        <LessonOutline content={content} openId={openId} onOpen={setOpenId} onChange={change} />
        <div className="flex min-w-0 flex-col gap-6">
          {lesson ? (
            <LessonForm
              key={lesson.id}
              position={at + 1}
              lesson={lesson}
              version={version}
              reload={reload}
              onChange={(changed) => {
                changeLesson(lesson.id, changed);
              }}
            />
          ) : (
            <TrackForm content={content} onChange={change} />
          )}
        </div>
      </div>
      <div>
        <Button
          variant="ghost"
          onClick={() => {
            setDialog('discard');
          }}
        >
          Throw this draft away
        </Button>
      </div>
      {dialog === 'publish' && <PublishDialog version={version} saver={saver} onClose={close} />}
      {dialog === 'discard' && <DiscardDialog version={version} saver={saver} onClose={close} />}
    </div>
  );
}

function ReadVersion({ version: { content, versionNo, status } }: { version: TrackVersion }) {
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-[1_1_320px]">
          <h1 className="text-2xl leading-8 font-extrabold break-words">
            {content.title}, version {versionNo}
          </h1>
          <p className="s-muted">
            {status === 'published' ? 'Staff see this version.' : 'An earlier version.'} It cannot
            be changed.
          </p>
        </div>
        <LaterLink href="/admin/learning" className="s-btn s-btn--secondary">
          All lessons
        </LaterLink>
      </header>
      <ol className="flex max-w-[800px] flex-col gap-5">
        {content.lessons.map(({ id, title, body, questions }, index) => (
          <li key={id} className="s-card s-card--flat flex flex-col gap-4 p-6">
            <h2 className="s-h3 break-words">
              {index + 1}. {title}
            </h2>
            {body && <ReadOnly label={title} text={body} />}
            {questions.map((question) => (
              <div key={question.id}>
                <h3 className="font-bold break-words">{question.question}</h3>
                <p className="break-words">
                  {question.options[question.correct]}. {question.explanation}
                </p>
              </div>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

const isWaiting = ({ files }: TrackVersion) => files.some(({ state }) => state === 'checking');

/** One version of the lessons: a draft to write, or a published one to look at (FR-SLS-004). */
export function TrackVersionPage({ id }: { id: string }) {
  const load = useCallback(() => getTrackVersion(id), [id]);
  const { data: version, error, reload } = useWatched(load, isWaiting);
  if (!version) return <Waking error={error} />;
  return version.status === 'draft' ? (
    <Writer key={id} version={version} reload={reload} />
  ) : (
    <ReadVersion version={version} />
  );
}
