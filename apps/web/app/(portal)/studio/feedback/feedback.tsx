'use client';

import { Badge, Button, StatusBadge, Textarea, useToast } from '@studio/ui';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Avatar } from '../../../../components/avatar.tsx';
import { EmptySection } from '../../../../components/empty-section.tsx';
import { FormError, MainLink } from '../../../../components/form-parts.tsx';
import { Messages } from '../../../../components/messages.tsx';
import { useNews, useReadAbout } from '../../../../components/news.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { findSection } from '../../../../lib/portals.ts';
import { getFeedback, momentInKigali, sendReply, type Thread } from '../../../../lib/review.ts';

/** Whoever of the staff wrote last. */
const writerOf = ({ messages }: Thread) =>
  messages.findLast(({ byStudent }) => !byStudent)?.author ?? 'Your reviewer';

function ThreadLink({
  thread,
  isOpen,
  onOpen,
}: {
  thread: Thread;
  isOpen: boolean;
  onOpen: () => void;
}) {
  const newest = thread.messages.at(-1);
  const isNew = thread.unread && !isOpen;
  return (
    <li>
      <button
        type="button"
        className="thread-link"
        aria-current={isOpen || undefined}
        onClick={onOpen}
      >
        <Avatar name={writerOf(thread)} />
        {isNew && <span className="sr-only">New: </span>}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-bold break-words">{writerOf(thread)}</span>
          <span className="s-small s-muted break-words">
            {thread.title}
            {newest && `, ${momentInKigali(newest.createdAt)}`}
          </span>
        </span>
        {isNew && <span aria-hidden className="news-dot" />}
      </button>
    </li>
  );
}

function Conversation({
  thread,
  isChosen,
  onReplied,
}: {
  thread: Thread;
  isChosen: boolean;
  onReplied: () => void;
}) {
  // On a wide screen the newest one is open without being chosen.
  const isSeen = isChosen || matchMedia('(min-width: 1024px)').matches;
  useReadAbout({ artifactId: thread.artifactId }, isSeen && thread.unread);
  const toast = useToast();
  const { fullName } = usePortalSession().session.user;
  const [text, setText] = useState('');
  const { pending, error, onSubmit } = useAction(async () => {
    await sendReply(thread.artifactId, text);
    setText('');
    toast({ kind: 'success', title: 'Reply sent' });
    onReplied();
  });
  const { status, messages } = thread;
  const requests =
    status === 'revision_needed'
      ? messages.filter(({ kind, state }) => kind === 'revision_prompt' && state === 'open')
      : [];
  return (
    <section aria-label={thread.title} className="flex min-w-0 flex-col gap-6">
      {requests.length > 0 ? (
        <div className="next-change">
          <div className="flex min-w-0 flex-[1_1_300px] flex-col items-start gap-2">
            <Badge icon={<RotateCcw size={16} aria-hidden />}>Next step</Badge>
            <h2 className="s-h2 break-words">{thread.title}</h2>
            {requests.map(({ id, body }) => (
              <p key={id} className="break-words whitespace-pre-wrap">
                {body}
              </p>
            ))}
          </div>
          <MainLink href={`/studio/evidence?open=${thread.artifactId}`}>Make the change</MainLink>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="s-h2 min-w-0 flex-1 break-words">{thread.title}</h2>
          {status !== 'uploading' && status !== 'quarantined' && <StatusBadge status={status} />}
        </div>
      )}
      <Messages messages={messages} student={fullName} />
      <form className="flex flex-col items-start gap-3" onSubmit={onSubmit}>
        <div className="w-full">
          <Textarea
            label="Write a reply"
            maxLength={4000}
            required
            value={text}
            error={error?.field('body')}
            onChange={({ target }) => {
              setText(target.value);
            }}
          />
        </div>
        <Button type="submit" loading={pending}>
          Send reply
        </Button>
        <FormError>{error?.summary}</FormError>
      </form>
    </section>
  );
}

export function FeedbackPage() {
  const [openId, setOpenId] = useState(useSearchParams().get('about'));
  const [round, setRound] = useState(0);
  // A message that arrives while the page is open shows up too.
  const { data, error } = useLoaded(getFeedback, '', round + useNews().looks);
  if (!data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const section = findSection('/studio/feedback');
  const [newest] = data.threads;
  if (!newest) return section && <EmptySection section={section} />;
  const chosen = data.threads.find(({ artifactId }) => artifactId === openId);
  const shown = chosen ?? newest;
  return (
    <div className="feedback px-4 py-8 md:px-8" data-open={chosen !== undefined || undefined}>
      <div className="feedback__list">
        <h1 className="s-display">Feedback</h1>
        <ul className="flex flex-col gap-2">
          {data.threads.map((thread) => (
            <ThreadLink
              key={thread.artifactId}
              thread={thread}
              isOpen={thread === shown}
              onOpen={() => {
                setOpenId(thread.artifactId);
              }}
            />
          ))}
        </ul>
      </div>
      <div className="feedback__thread">
        <div className="pb-3 lg:hidden">
          <Button
            variant="ghost"
            icon={<ArrowLeft size={20} strokeWidth={1.75} aria-hidden />}
            onClick={() => {
              setOpenId(null);
            }}
          >
            All feedback
          </Button>
        </div>
        <Conversation
          key={shown.artifactId}
          thread={shown}
          isChosen={chosen !== undefined}
          onReplied={() => {
            setRound((before) => before + 1);
          }}
        />
      </div>
    </div>
  );
}
