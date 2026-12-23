'use client';

import { countWords, type CourseCode } from '@studio/shared';
import { Button, loadToastList, ProgressRing } from '@studio/ui';
import {
  Check,
  CloudOff,
  House,
  LoaderCircle,
  Maximize2,
  MessageCircle,
  Minimize2,
  TriangleAlert,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePortalSession } from '../../../../../components/portal-session.tsx';
import { CommentsBeside, TextComments } from '../../../../../components/text-comments.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { useNews, useReadAbout } from '../../../../../components/news.tsx';
import { getComments, type TextThread } from '../../../../../lib/comments.ts';
import { countOf } from '../../../../../lib/courses.ts';
import { deviceDrafts } from '../../../../../lib/drafts.ts';
import { useLoaded } from '../../../../../lib/hooks.ts';
import { prepareForOffline } from '../../../../../lib/offline.ts';
import { SectionSync, type SyncState } from '../../../../../lib/section-sync.ts';
import {
  getWorkbook,
  paceOf,
  saveSection,
  sendHeartbeat,
  type Section,
  type Workbook as WorkbookData,
} from '../../../../../lib/workbook.ts';

/** On a busy phone, the screen lags this far behind what was drawn. */
const SCREEN_LAG_MS = 100;
/** Two frames and a moment on, whatever was being drawn is on the screen. */
const painted = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, SCREEN_LAG_MS)));
  });

// The editor is large. On a slow phone its download would hold up the rest of the page.
const Editor = dynamic(() => painted().then(async () => (await import('./editor.tsx')).Editor), {
  ssr: false,
});
const Stage = dynamic(() => painted().then(async () => (await import('./stage.tsx')).Stage), {
  ssr: false,
  // As tall as the menu, so that nothing moves when it arrives.
  loading: () => <div className="h-20" />,
});
const Versions = dynamic(
  () => painted().then(async () => (await import('./versions.tsx')).Versions),
  { ssr: false },
);
const Conflict = dynamic(() => import('./conflict.tsx').then((module) => module.Conflict), {
  ssr: false,
});

/** Once these are here, this device has all that writing without a connection needs. */
const partsLoaded = async () => {
  await painted();
  await Promise.all([
    import('./editor.tsx'),
    import('./stage.tsx'),
    import('./versions.tsx'),
    import('./references.tsx'),
    loadToastList(),
  ]);
};

const References = dynamic(async () => (await import('./references.tsx')).References, {
  ssr: false,
});
/** Stands beside the sections, but is made from them. */
const REFERENCES = 'references';

const HEARTBEAT_MS = 30_000;
/** The counter changes at most twice a second (TDB 3.6). */
const COUNT_MS = 500;

/** The workbook, and what this device still has to send. */
async function load(id: string) {
  const workbook = await getWorkbook(id);
  const drafts = await Promise.all(
    workbook.sections.map(({ id: sectionId }) =>
      deviceDrafts.read(sectionId).catch(() => undefined),
    ),
  );
  return { workbook, drafts };
}

function makeSync(
  workbookId: string,
  section: Section,
  draft: Parameters<typeof deviceDrafts.write>[0] | undefined,
) {
  return new SectionSync({
    section,
    draft,
    drafts: deviceDrafts,
    save: (revision, change) => saveSection(workbookId, section.id, revision, change),
    fetchSection: async () => {
      const { sections } = await getWorkbook(workbookId);
      const now = sections.find(({ id }) => id === section.id);
      if (!now) throw new Error('The section is gone');
      return now;
    },
  });
}

function saveText({ status, onDevice, problem }: SyncState) {
  switch (status) {
    case 'saved':
      return { icon: Check, text: 'Saved on this device and online' };
    case 'saving':
      return { icon: LoaderCircle, text: 'Saving' };
    case 'offline':
      return onDevice
        ? { icon: CloudOff, text: 'Offline. Saved on this device' }
        : { icon: TriangleAlert, text: 'Not saved. Keep this page open' };
    case 'conflict':
      return { icon: TriangleAlert, text: 'Changed on another device' };
    case 'failed':
      return { icon: TriangleAlert, text: `Not saved online. ${problem ?? ''}` };
  }
}

function SaveIndicator({ state }: { state: SyncState }) {
  const { icon: Icon, text } = saveText(state);
  return (
    <p
      role="status"
      // On a phone, a row of its own. The page would jump whenever the text gets longer.
      className={`s-small flex w-full items-center gap-2 md:w-auto ${state.status === 'saved' ? 'text-ok' : ''}`}
    >
      <Icon size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />
      {text}
    </p>
  );
}

export function Workbook({ id }: { id: string }) {
  const { data, error } = useLoaded(load, id);
  if (!data) {
    return (
      <div className="mx-auto max-w-[480px] px-5 py-14">
        <Waking error={error} />
      </div>
    );
  }
  return <WritingDesk key={id} workbook={data.workbook} drafts={data.drafts} />;
}

function WritingDesk({
  workbook,
  drafts,
}: {
  workbook: WorkbookData;
  drafts: Awaited<ReturnType<typeof load>>['drafts'];
}) {
  const { id, sections, title, wordTarget, activeSeconds } = workbook;
  const { session } = usePortalSession();
  const [syncs] = useState(
    () =>
      new Map(sections.map((section, index) => [section.id, makeSync(id, section, drafts[index])])),
  );
  const [counts, setCounts] = useState(
    () =>
      new Map(
        sections.map((section, index) => {
          const draft = drafts[index]?.contentMd;
          return [section.id, draft === undefined ? section.wordCount : countWords(draft)];
        }),
      ),
  );
  // A notification leads to the section it is about, with its comments open.
  const wanted = useSearchParams().get('comments');
  const [currentId, setCurrentId] = useState(
    () => sections.find((one) => one.id === wanted)?.id ?? sections[0]?.id,
  );
  const [showsComments, setShowsComments] = useState(wanted !== null);
  const [round, setRound] = useState(0);
  // Without a connection there are none to show, and the writing goes on.
  const comments = useLoaded(getComments, id, round + useNews().looks).data?.threads;
  const [isFocused, setIsFocused] = useState(false);
  const section = sections.find((one) => one.id === currentId);
  const sync = currentId === undefined ? undefined : syncs.get(currentId);

  useEffect(() => {
    void partsLoaded()
      .then(() => prepareForOffline(true))
      // Lost on the way. The page itself says what is missing.
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const saveAll = () => {
      for (const one of syncs.values()) void one.flush();
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveAll();
    };
    // Text left on the device by an earlier visit goes online straight away.
    saveAll();
    addEventListener('online', saveAll);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      removeEventListener('online', saveAll);
      document.removeEventListener('visibilitychange', onHide);
      saveAll();
      for (const one of syncs.values()) one.stop();
    };
  }, [syncs]);

  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const pace = paceOf(total, activeSeconds);

  return (
    <div className="flex min-h-dvh flex-col bg-(--bg-deep)">
      <header className="border-line bg-bg sticky top-0 z-20 flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4 py-2">
        <Link
          href="/studio"
          prefetch={false}
          aria-label="Back to Home"
          className="s-btn s-btn--ghost s-btn--icon"
        >
          <House size={22} strokeWidth={1.75} aria-hidden />
        </Link>
        <div className="mr-auto min-w-0">
          <p className="truncate font-bold">{title}</p>
          <p className="s-small s-muted">{workbook.courseCode}</p>
        </div>
        {sync && <SectionState sync={sync} />}
        <div className="flex items-center gap-3">
          {wordTarget !== null && !session.appearance.calmMode && (
            <ProgressRing
              flashes
              size={44}
              label="Words written"
              value={total}
              max={wordTarget}
              valueText={`${total} of ${countOf(wordTarget, 'word')}`}
            />
          )}
          <div className="tabular-nums">
            <p className="font-bold">
              {wordTarget === null
                ? countOf(total, 'word')
                : `${total.toLocaleString('en-GB')} / ${countOf(wordTarget, 'word')}`}
            </p>
            {pace !== undefined && (
              <p className="s-small s-muted">{countOf(pace, 'word')} an hour</p>
            )}
          </div>
        </div>
        <span className="hidden md:block">
          <Button
            aria-pressed={isFocused}
            icon={
              isFocused ? <Minimize2 size={18} aria-hidden /> : <Maximize2 size={18} aria-hidden />
            }
            onClick={() => {
              setIsFocused(!isFocused);
            }}
          >
            Focus mode
          </Button>
        </span>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <nav
          aria-label="Sections"
          className={`flex shrink-0 gap-1 overflow-x-auto px-3 py-3 md:sticky md:top-[72px] md:h-[calc(100dvh-72px)] md:w-60 md:flex-col md:overflow-y-auto ${isFocused ? 'md:hidden' : ''}`}
        >
          {sections.map((one) => (
            <button
              key={one.id}
              type="button"
              className="rail-link shrink-0 text-left"
              aria-current={one.id === currentId ? 'true' : undefined}
              onClick={() => {
                void sync?.flush();
                setCurrentId(one.id);
              }}
            >
              <span>
                {one.title}
                <span className="block text-xs leading-4 tabular-nums">
                  {countOf(counts.get(one.id) ?? 0, 'word')}
                </span>
              </span>
            </button>
          ))}
          <button
            type="button"
            className="rail-link shrink-0 text-left"
            aria-current={currentId === REFERENCES ? 'true' : undefined}
            onClick={() => {
              void sync?.flush();
              setCurrentId(REFERENCES);
            }}
          >
            References
          </button>
        </nav>
        {currentId === REFERENCES && (
          <References texts={[...syncs.values()].map((one) => one.text)} />
        )}
        {section && sync && (
          <SectionDesk
            key={section.id}
            workbookId={id}
            course={workbook.courseCode}
            section={section}
            sync={sync}
            student={workbook.student}
            comments={comments}
            showsComments={showsComments}
            onShowComments={setShowsComments}
            onCommented={() => {
              setRound(round + 1);
            }}
            onCount={(count) => {
              setCounts((earlier) => new Map(earlier).set(section.id, count));
            }}
          />
        )}
      </div>
    </div>
  );
}

const useSync = (sync: SectionSync) =>
  useSyncExternalStore(sync.subscribe, sync.getState, sync.getState);

const SectionState = ({ sync }: { sync: SectionSync }) => <SaveIndicator state={useSync(sync)} />;

function SectionDesk({
  workbookId,
  course,
  section,
  sync,
  onCount,
  student,
  comments,
  showsComments,
  onShowComments,
  onCommented,
}: {
  workbookId: string;
  course: CourseCode;
  section: Section;
  sync: SectionSync;
  onCount: (count: number) => void;
  student: string;
  /** Of the whole workbook. `undefined` until they are here. */
  comments: TextThread[] | undefined;
  showsComments: boolean;
  onShowComments: (shows: boolean) => void;
  onCommented: () => void;
}) {
  const threads = useMemo(
    () => comments?.filter(({ sectionId }) => sectionId === section.id) ?? [],
    [comments, section.id],
  );
  const openCount = threads.filter(({ state: one }) => one === 'open').length;
  const [openId, setOpenId] = useState<string>();
  useReadAbout({ sectionId: section.id }, showsComments);
  const state = useSync(sync);
  const { edition } = state;
  // Read again only when the text was replaced, not on every key.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `edition` says when
  const text = useMemo(() => sync.text, [sync, edition]);
  const lastBeat = useRef(0);
  const latestWords = useRef('');
  const counting = useRef<ReturnType<typeof setTimeout>>(undefined);

  const onChange = useCallback(
    (markdown: string, words: string) => {
      sync.change(markdown);
      latestWords.current = words;
      counting.current ??= setTimeout(() => {
        counting.current = undefined;
        onCount(countWords(latestWords.current));
      }, COUNT_MS);
      if (Date.now() - lastBeat.current < HEARTBEAT_MS) return;
      lastBeat.current = Date.now();
      // Only the measured time suffers when one is lost.
      void sendHeartbeat(workbookId).catch(() => undefined);
    },
    [sync, onCount, workbookId],
  );

  return (
    <article className="flex min-w-0 flex-1 flex-col gap-6 px-5 pt-6 pb-3 md:px-10 xl:flex-row xl:justify-center">
      <div className="mx-auto flex w-full max-w-[720px] min-w-0 flex-1 flex-col gap-4 xl:mx-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="s-h1">{section.title}</h1>
          {threads.length > 0 && (
            <Button
              aria-expanded={showsComments}
              icon={<MessageCircle size={18} strokeWidth={1.75} aria-hidden />}
              onClick={() => {
                onShowComments(!showsComments);
              }}
            >
              Comments{openCount > 0 && `, ${openCount} open`}
            </Button>
          )}
          <div className="w-40">
            <Stage
              value={state.maturity}
              onChange={(value) => {
                sync.setMaturity(value);
              }}
            />
          </div>
        </div>
        <Editor
          key={edition}
          label={section.title}
          text={text}
          course={course}
          onChange={onChange}
          threads={threads}
          openId={openId}
          onOpen={(chosen) => {
            setOpenId(chosen);
            onShowComments(true);
          }}
        />
        <div>
          <Versions
            workbookId={workbookId}
            sectionId={section.id}
            onRestore={(contentMd) => {
              sync.restore(contentMd);
              onCount(countWords(contentMd));
            }}
          />
        </div>
      </div>
      {showsComments && threads.length > 0 && (
        <CommentsBeside comesIntoView>
          <TextComments
            threads={threads}
            student={student}
            part="student"
            openId={openId}
            onOpen={({ id }) => {
              setOpenId(id === openId ? undefined : id);
            }}
            onChanged={onCommented}
          />
        </CommentsBeside>
      )}
      {state.theirs !== undefined && (
        <Conflict
          mine={sync.text}
          theirs={state.theirs}
          onChoose={(whose) => {
            sync.choose(whose);
            onCount(countWords(sync.text));
          }}
        />
      )}
    </article>
  );
}
