import type { CommentState } from '@studio/shared';
import { Badge } from '@studio/ui';
import { Check, RotateCcw, Users } from 'lucide-react';
import { momentInKigali, type Message } from '../lib/review.ts';
import { Avatar } from './avatar.tsx';

const REQUEST: Record<CommentState, string> = {
  open: 'Change asked for',
  addressed: 'Sent again since',
  resolved: 'Done',
};

/** What was said, the oldest first. The reader's own words are on the right. */
export function Messages({ messages, student }: { messages: Message[]; student: string }) {
  return (
    <ol className="flex flex-col gap-4">
      {messages.map(({ id, mine, byStudent, author, kind, state, body, createdAt }) => {
        const name = byStudent ? student : (author ?? 'Former staff');
        return (
          <li key={id} className="message" data-mine={mine || undefined}>
            {!mine && <Avatar name={name} />}
            <div className="message__bubble">
              <p className="s-small flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong>{mine ? 'You' : name}</strong>
                <span>{momentInKigali(createdAt)}</span>
                {kind === 'peer_feedback' && (
                  <Badge icon={<Users size={16} aria-hidden />}>
                    {mine ? 'Your feedback' : 'From a classmate'}
                  </Badge>
                )}
                {kind === 'revision_prompt' && (
                  <Badge
                    icon={
                      state === 'open' ? (
                        <RotateCcw size={16} aria-hidden />
                      ) : (
                        <Check size={16} aria-hidden />
                      )
                    }
                  >
                    {REQUEST[state]}
                  </Badge>
                )}
              </p>
              <p className="break-words whitespace-pre-wrap">{body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
