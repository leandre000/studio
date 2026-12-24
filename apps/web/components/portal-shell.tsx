'use client';

import { BottomNav, loadToastList, ToastProvider } from '@studio/ui';
import { setNonce } from 'get-nonce';
import { User } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { showAppearance } from '../lib/appearance.ts';
import { keepOnDevice, prepareForOffline } from '../lib/offline.ts';
import { useSessionHere } from '../lib/hooks.ts';
import {
  IN_PHONE_BAR,
  isPortalPage,
  isFullScreen,
  newsOf,
  portalFor,
  sectionHrefOf,
  settingsOf,
  visibleGroups,
  type Portal,
} from '../lib/portals.ts';
import { nextPage, type Session } from '../lib/session.ts';
import { Avatar } from './avatar.tsx';
import { Logo } from './logo.tsx';
import { NewsLink, NewsProvider } from './news.tsx';
import { PortalSessionContext } from './portal-session.tsx';
import { Waking } from './waking.tsx';
import { LaterLink } from './later-link.tsx';

// Not on Home, which has to open fast.
const StudioGuide = dynamic(async () => (await import('./studio-guide.tsx')).StudioGuide);
const LiveBar = dynamic(async () => (await import('./live-bar.tsx')).LiveBar);

const pagesOf = (session: Session): string[] => {
  const portal = portalFor(session.roles);
  const sections = visibleGroups(portal, session.roles).flatMap((group) => group.sections);
  return [...sections.map((section) => section.href), settingsOf(portal), newsOf(portal) ?? ''];
};

/** Signed in completely, and on a page this person's roles give them. */
const belongsHere = (session: Session, here: string) => {
  if (nextPage(session) !== portalFor(session.roles).home) return false;
  // An address that does not exist stays, so that the page can say so.
  const section = sectionHrefOf(here);
  return pagesOf(session).includes(section) || !isPortalPage(section);
};

/** The frame around every portal page: who is signed in, and how to get around. */
export function PortalShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    // Dialogs add a style that stops the page behind them from scrolling, and the security
    // policy only allows it with the nonce this document was loaded with.
    const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    if (nonce) setNonce(nonce);
  }, []);
  const { session: found, error } = useSessionHere(belongsHere);
  const [changes, setChanges] = useState<Partial<Session>>({});
  const session = useMemo(() => found && { ...found, ...changes }, [found, changes]);
  const update = useCallback((change: Partial<Session>) => {
    setChanges((earlier) => ({ ...earlier, ...change }));
  }, []);
  const appearance = session?.appearance;
  useEffect(() => {
    if (appearance) showAppearance(appearance);
  }, [appearance]);
  const { sound = false, haptics = false } = appearance ?? {};
  useEffect(() => {
    // Most people have neither, and then nothing is loaded.
    if (!sound && !haptics) return;
    let stop: (() => void) | undefined;
    let isOver = false;
    import('../lib/feedback.ts')
      .then(({ giveFeedback }) => {
        if (!isOver) stop = giveFeedback({ sound, haptics });
      })
      .catch(() => undefined);
    return () => {
      isOver = true;
      stop?.();
    };
  }, [sound, haptics]);
  const context = useMemo(() => session && { session, update }, [session, update]);

  if (!context) {
    return (
      <main className="mx-auto max-w-[480px] px-5 py-14">
        <Waking error={error} />
      </main>
    );
  }
  const portal = portalFor(context.session.roles);
  const Frame = portal.home === '/studio' ? StudentFrame : StaffFrame;
  return (
    <PortalSessionContext value={context}>
      <ToastProvider>
        <NewsProvider href={newsOf(portal)}>
          <a href={`#${PAGE_ID}`} className="s-btn s-btn--primary skip-link">
            Skip to the page
          </a>
          <Frame portal={portal} session={context.session}>
            {children}
          </Frame>
        </NewsProvider>
      </ToastProvider>
    </PortalSessionContext>
  );
}

/** Where the link for people who use a keyboard leads, past the menu (WCAG 2.4.1). */
const PAGE_ID = 'page';
const PAGE = { id: PAGE_ID, tabIndex: -1 } as const;

const PREPARE_AFTER_MS = 5000;
const LIVE_AFTER_MS = 2500;

interface FrameProps {
  portal: Portal;
  session: Session;
  children: ReactNode;
}

function RailLinks({ portal, session }: Omit<FrameProps, 'children'>) {
  const here = sectionHrefOf(usePathname());
  return visibleGroups(portal, session.roles).map(({ title, sections }) => (
    <div key={title ?? ''} className="flex shrink-0 gap-1 md:flex-col">
      {title && <p className="s-small s-muted hidden px-3 pt-4 pb-1 md:block">{title}</p>}
      {sections.map(({ href, label, caption, icon: Icon }) => (
        <LaterLink
          key={href}
          href={href}
          className="rail-link"
          aria-current={href === here ? 'page' : undefined}
        >
          <Icon size={20} strokeWidth={1.75} aria-hidden />
          <span>
            {label}
            {caption && <span className="block text-xs leading-4">{caption}</span>}
          </span>
        </LaterLink>
      ))}
    </div>
  ));
}

function YouLink({ portal, session }: Omit<FrameProps, 'children'>) {
  const href = settingsOf(portal);
  const name = session.user.fullName;
  return (
    <LaterLink
      href={href}
      className="rail-link shrink-0"
      aria-current={usePathname() === href ? 'page' : undefined}
    >
      <Avatar name={name} />
      <span className="truncate">{name}</span>
      <span className="sr-only">, your settings</span>
    </LaterLink>
  );
}

/** A floating rail, and on a phone the round bar at the bottom (TDB 3.13, rule 5). */
function StudentFrame({ portal, session, children }: FrameProps) {
  const path = usePathname();
  const here = sectionHrefOf(path);
  const [isSettled, setIsSettled] = useState(false);
  useEffect(() => {
    // The page that was asked for comes first.
    const later = setTimeout(() => {
      setIsSettled(true);
    }, LIVE_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, []);
  useEffect(() => {
    void keepOnDevice('/auth/session', session);
  }, [session]);
  useEffect(() => {
    // After the page itself, which matters more on a slow connection.
    const later = setTimeout(() => {
      void loadToastList()
        .then(() => prepareForOffline(false))
        // No connection any more. The next visit asks again.
        .catch(() => undefined);
    }, PREPARE_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, []);
  if (isFullScreen(path))
    return (
      <main {...PAGE} className="min-h-dvh">
        {children}
      </main>
    );
  const items = IN_PHONE_BAR.map(({ href, label, icon: Icon }) => ({
    href,
    label,
    icon: <Icon size={24} strokeWidth={1.75} aria-hidden />,
    raised: href === '/studio/workbook',
  }));
  return (
    <div className="bg-night flex min-h-dvh">
      <nav
        aria-label="Main"
        className="s-card sticky top-4 my-4 ml-4 hidden h-[calc(100dvh-32px)] w-60 shrink-0 flex-col gap-1 overflow-y-auto rounded-[28px] px-3 py-5 md:flex"
      >
        <div className="px-2.5 pb-5">
          <Logo name={portal.name} />
        </div>
        <RailLinks portal={portal} session={session} />
        <div className="flex shrink-0 gap-1 md:mt-auto md:flex-col">
          <NewsLink />
          <YouLink portal={portal} session={session} />
        </div>
      </nav>
      <main {...PAGE} className="min-w-0 flex-1 pb-28 md:pb-0">
        {children}
      </main>
      {path !== portal.home && !session.appearance.calmMode && (
        <StudioGuide userId={session.user.id} here={here} />
      )}
      {isSettled && !path.startsWith('/studio/live') && <LiveBar />}
      <div className="md:hidden">
        <BottomNav
          current={here}
          link={LaterLink}
          items={[
            ...items,
            {
              href: settingsOf(portal),
              label: 'You',
              icon: <User size={24} strokeWidth={1.75} aria-hidden />,
            },
          ]}
        />
      </div>
    </div>
  );
}

/** Calm and dense: a dark rail in both themes, which scrolls sideways on a phone. */
function StaffFrame({ portal, session, children }: FrameProps) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <nav
        aria-label="Main"
        data-theme="dark"
        className="border-line sticky top-0 z-10 flex shrink-0 gap-1 overflow-x-auto bg-(--bg-deep) px-3 py-2 [--rail-link-height:48px] md:h-dvh md:w-[244px] md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-r md:py-4"
      >
        <div className="hidden px-2 pb-4 md:block">
          <Logo name={portal.name} />
        </div>
        <RailLinks portal={portal} session={session} />
        <div className="flex shrink-0 gap-1 md:mt-auto md:flex-col">
          <NewsLink />
          <YouLink portal={portal} session={session} />
        </div>
      </nav>
      <main {...PAGE} className="flex min-w-0 flex-1 flex-col">
        {children}
      </main>
    </div>
  );
}
