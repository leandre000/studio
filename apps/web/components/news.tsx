'use client';

import { Bell } from 'lucide-react';
import { usePathname } from 'next/navigation';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { countUnread, markRead, type Work } from '../lib/notifications.ts';
import { LaterLink } from './later-link.tsx';

/** The page that was asked for comes first. */
const LOOK_AFTER_MS = 2_000;
const LOOK_AGAIN_MS = 120_000;
const MOST_COUNTED = 9;

interface News {
  /** The page that lists what is new. Funders have none. */
  href: string | undefined;
  unread: number;
  /** Goes up each time the studio looked, so that lists can look again too. */
  looks: number;
  /** Marks what is about this work as read, or everything. */
  read: (work?: Work) => Promise<void>;
}

const NewsContext = createContext<News | null>(null);

export function useNews(): News {
  const value = use(NewsContext);
  if (!value) throw new Error('useNews needs a PortalShell above it');
  return value;
}

/** Counts what somebody has not read: on each page, and every two minutes while they look. */
export function NewsProvider({
  href,
  children,
}: {
  href: string | undefined;
  children: ReactNode;
}) {
  const path = usePathname();
  const [{ unread, looks }, setFound] = useState({ unread: 0, looks: 0 });
  const look = useCallback(async () => {
    try {
      const found = await countUnread();
      setFound((before) => ({ unread: found, looks: before.looks + 1 }));
    } catch {
      // The count before stays. If something is wrong, the page itself says so.
    }
  }, []);
  useEffect(() => {
    if (href === undefined) return;
    const first = setTimeout(() => void look(), LOOK_AFTER_MS);
    const again = setInterval(() => {
      if (document.visibilityState === 'visible') void look();
    }, LOOK_AGAIN_MS);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [look, href, path]);
  const read = useCallback(
    async (work?: Work) => {
      await markRead(work);
      await look();
    },
    [look],
  );
  const news = useMemo(() => ({ href, unread, looks, read }), [href, unread, looks, read]);
  return <NewsContext value={news}>{children}</NewsContext>;
}

/** Once somebody has this work open, what is new about it is read. */
export function useReadAbout({ artifactId, sectionId }: Work, isOpen = true) {
  const { read } = useNews();
  useEffect(() => {
    // If it fails, the mark stays until the next time, which does no harm.
    if (isOpen) read({ artifactId, sectionId }).catch(() => undefined);
  }, [read, artifactId, sectionId, isOpen]);
}

const shown = (unread: number) => (unread > MOST_COUNTED ? `${MOST_COUNTED}+` : String(unread));

/** In the menu at the side. */
export function NewsLink() {
  const { href, unread } = useNews();
  const path = usePathname();
  if (href === undefined) return null;
  return (
    <LaterLink
      href={href}
      className="rail-link shrink-0"
      aria-current={path === href ? 'page' : undefined}
    >
      <Bell size={20} strokeWidth={1.75} aria-hidden />
      <span>
        Notifications
        {unread > 0 && <span className="sr-only">, {unread} new</span>}
      </span>
      {unread > 0 && (
        <span className="news-count ml-auto" aria-hidden>
          {shown(unread)}
        </span>
      )}
    </LaterLink>
  );
}

/** Beside the greeting on a phone, where there is no menu at the side. */
export function NewsBell() {
  const { href, unread } = useNews();
  if (href === undefined) return null;
  return (
    <LaterLink
      href={href}
      aria-label={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'}
      className="s-btn s-btn--secondary s-btn--icon news-bell md:hidden"
    >
      <Bell size={24} strokeWidth={1.75} aria-hidden />
      {unread > 0 && <span className="news-count">{shown(unread)}</span>}
    </LaterLink>
  );
}
