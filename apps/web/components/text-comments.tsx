import type { CommentState } from '@studio/shared';
import { Badge, Button, Textarea } from '@studio/ui';
import { Check, CircleDot, PencilLine } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isBesideText, replyToComment, setCommentState, type TextThread } from '../lib/comments.ts';
import { useAction } from '../lib/hooks.ts';
import { FormError } from './form-parts.tsx';
import { Messages } from './messages.tsx';

const STATES = {
  open: { text: 'Open', icon: CircleDot },
  addressed: { text: 'Updated since', icon: PencilLine },
  resolved: { text: 'Settled', icon: Check },
} satisfies Record<CommentState, object>;

/** What this person can do next with a comment. Settling it is for staff (FR-FDB-004). */
const nextState = (
  state: CommentState,
  isStaff: boolean,
): { state: CommentState; label: string } | undefined => {
  if (isStaff) {
    return state === 'resolved'
      ? { state: 'open', label: 'Open it again' }
      : { state: 'resolved', label: 'Settle this' };
  }
  return state === 'open' ? { state: 'addressed', label: "I've updated this" } : undefined;
};

interface ThreadProps {
  thread: TextThread;
  student: string;
  /** Administrators read along, and do neither. */
  part: 'student' | 'staff' | 'reader';
  isOpen: boolean;
  onOpen: () => void;
  onChanged: () => void;
}

function Answer({ thread, part, onChanged }: Pick<ThreadProps, 'thread' | 'part' | 'onChanged'>) {
  const [text, setText] = useState('');
  const reply = useAction(async () => {
    await replyToComment(thread.id, text);
    setText('');
    onChanged();
  });
  const next = nextState(thread.state, part === 'staff');
  const change = useAction(async () => {
    if (next) await setCommentState(thread.id, next.state);
    onChanged();
  });
  return (
    <form className="flex flex-col gap-3" onSubmit={reply.onSubmit}>
      <Textarea
        label="Write a reply"
        rows={2}
        maxLength={4000}
        required
        value={text}
        error={reply.error?.field('body')}
        onChange={({ target }) => {
          setText(target.value);
        }}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={reply.pending}>
          Send reply
        </Button>
        {next && (
          <Button variant="ghost" loading={change.pending} onClick={change.run}>
            {next.label}
          </Button>
        )}
      </div>
      <FormError>{reply.error?.summary ?? change.error?.message}</FormError>
    </form>
  );
}

/**
 * Beside the text on a wide screen, where it scrolls by itself. Below the text on others, so
 * there the page goes to it when somebody opens it.
 */
export function CommentsBeside({
  comesIntoView = false,
  children,
}: {
  comesIntoView?: boolean;
  children: ReactNode;
}) {
  const place = useRef<HTMLElement>(null);
  useEffect(() => {
    if (comesIntoView && !isBesideText()) place.current?.scrollIntoView();
  }, [comesIntoView]);
  return (
    <aside ref={place} aria-label="Comments" className="comments-beside">
      {children}
    </aside>
  );
}

function ThreadCard({ thread, student, part, isOpen, onOpen, onChanged }: ThreadProps) {
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isOpen) card.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);
  const { text, icon: Icon } = STATES[thread.state];
  return (
    <li ref={card} className="text-thread" data-open={isOpen || undefined}>
      <button type="button" className="text-thread__quote" aria-expanded={isOpen} onClick={onOpen}>
        <Badge icon={<Icon size={16} strokeWidth={1.75} aria-hidden />}>{text}</Badge>
        <span className="line-clamp-3 break-words">
          {thread.quote === '' ? 'About the whole section' : `“${thread.quote}”`}
        </span>
      </button>
      <Messages messages={thread.messages} student={student} />
      {isOpen && part !== 'reader' && (
        <Answer key={thread.state} thread={thread} part={part} onChanged={onChanged} />
      )}
    </li>
  );
}

/** The comments beside one section. What is settled is out of the way, and still there. */
export function TextComments({
  threads,
  openId,
  onOpen,
  ...rest
}: Pick<ThreadProps, 'student' | 'part' | 'onChanged'> & {
  threads: TextThread[];
  openId: string | undefined;
  onOpen: (thread: TextThread) => void;
}) {
  const settled = threads.filter(({ state }) => state === 'resolved');
  const listOf = (some: TextThread[]) => (
    <ul className="flex flex-col gap-4">
      {some.map((thread) => (
        <ThreadCard
          key={thread.id}
          {...rest}
          thread={thread}
          isOpen={thread.id === openId}
          onOpen={() => {
            onOpen(thread);
          }}
        />
      ))}
    </ul>
  );
  return (
    <>
      {listOf(threads.filter(({ state }) => state !== 'resolved'))}
      {settled.length > 0 && (
        <details>
          <summary className="s-small min-h-11 cursor-pointer py-3">
            Settled ({settled.length})
          </summary>
          {listOf(settled)}
        </details>
      )}
    </>
  );
}
