'use client';

import type { NotificationKind } from '@studio/shared';
import { Button } from '@studio/ui';
import {
  CircleCheck,
  Clock,
  FileCheck,
  FileX,
  Inbox,
  MessageCircle,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { useAction, useLoaded } from '../lib/hooks.ts';
import { getNotifications } from '../lib/notifications.ts';
import { momentInKigali } from '../lib/review.ts';
import { FormError } from './form-parts.tsx';
import { LaterLink } from './later-link.tsx';
import { useNews } from './news.tsx';
import { Waking } from './waking.tsx';

const KINDS: Record<NotificationKind, { text: string; icon: LucideIcon }> = {
  evidence_verified: { text: 'Your evidence was verified', icon: CircleCheck },
  revision_requested: { text: 'One change to make', icon: RotateCcw },
  new_feedback: { text: 'A new message for you', icon: MessageCircle },
  review_assigned: { text: 'A review for you', icon: Inbox },
  review_due: { text: 'A student still waits for an answer', icon: Clock },
  paper_waiting: { text: 'A paper waits for your approval', icon: FileCheck },
  paper_approved: { text: 'Your paper is approved. Choose who can read it', icon: FileCheck },
  paper_returned: { text: 'Your paper needs a change', icon: RotateCcw },
  paper_removed: { text: 'Your paper was taken down', icon: FileX },
};

/** Everything somebody was told, the newest first (FR-NTF-001). */
export function Notifications() {
  const { looks, read } = useNews();
  const { data, error } = useLoaded(getNotifications, '', looks);
  const all = useAction(() => read());
  return (
    <div className="flex max-w-[800px] flex-col gap-6 px-5 py-10 md:px-12">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="s-h1 flex-1">Notifications</h1>
        {data && data.unread > 0 && (
          <Button variant="ghost" loading={all.pending} onClick={all.run}>
            Mark all as read
          </Button>
        )}
      </header>
      <FormError>{all.error?.message}</FormError>
      {!data && <Waking error={error} />}
      {data?.items.length === 0 && (
        <div className="flex flex-col gap-1">
          <h2 className="s-h3">Nothing new</h2>
          <p className="s-muted">Decisions and messages about your work will be listed here.</p>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {data?.items.map(({ id, kind, title, href, isRead, createdAt }) => {
          const { text, icon: Icon } = KINDS[kind];
          return (
            <li key={id}>
              <LaterLink href={href} className="thread-link text-text no-underline">
                <Icon size={24} strokeWidth={1.75} aria-hidden className="shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={isRead ? '' : 'font-bold'}>
                    {!isRead && <span className="sr-only">New: </span>}
                    {text}
                  </span>
                  <span className="s-small s-muted break-words">
                    {title}, {momentInKigali(createdAt)}
                  </span>
                </span>
                {!isRead && <span aria-hidden className="news-dot" />}
              </LaterLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
