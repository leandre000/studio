'use client';

import { BottomNav, loadToastList, ToastProvider } from '@studio/ui';
import { setNonce } from 'get-nonce';
import { LayoutGrid, User } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { showAppearance } from '../lib/appearance.ts';
import { keepOnDevice, prepareForNoConnection, prepareForOffline } from '../lib/offline.ts';
import { useSessionHere } from '../lib/hooks.ts';
import {
  isPortalPage,
  isFullScreen,
  newsOf,
  portalFor,
  sectionHrefOf,
  morePageOf,
  phoneBarOf,
  settingsOf,
  visibleGroups,
  type Portal,
} from '../lib/portals.ts';
import { nextPage, type Session } from '../lib/session.ts';
import { Avatar } from './avatar.tsx';
import { FinderButton } from './finder-button.tsx';
import { Logo } from './logo.tsx';
import { NewsBell, NewsLink, NewsProvider } from './news.tsx';
import { PortalSessionContext } from './portal-session.tsx';
import { ThemeSwitch } from './theme-switch.tsx';
import { Waking } from './waking.tsx';
import { LaterLink } from './later-link.tsx';

// Not on Home, which has to open fast.
const StudioGuide = dynamic(async () => (await import('./studio-guide.tsx')).StudioGuide);
const LiveBar = dynamic(async () => (await import('./live-bar.tsx')).LiveBar);

const pagesOf = (session: Session): string[] => {
  const portal = portalFor(session.roles);
  const sections = visibleGroups(portal, session.roles).flatMap((group) => group.sections);
  return [
    ...sections.map((section) => section.href),
    settingsOf(portal),
    newsOf(portal),
    morePageOf(portal),
  ].filter((page) => page !== undefined);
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
    <div key={title ?? ''} className="flex shrink-0 flex-col gap-1">
      {title && <p className="s-small s-muted px-3 pt-4 pb-1">{title}</p>}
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
            {caption && <span className="s-small block">{caption}</span>}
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

/** On a phone, above every page: where you are, what is new, and how it looks. */
function PhoneBar({ portal }: { portal: Portal }) {
  const hasFinder = morePageOf(portal) !== undefined;
  return (
    <header className="relative z-10 flex items-center gap-2 px-5 pt-3 pb-1 md:hidden">
      <LaterLink
        href={portal.home}
        // Three buttons leave room only for the letters.
        className={`text-text mr-auto flex min-h-12 items-center ${hasFinder ? 'logo-alone' : ''}`}
      >
        <Logo />
      </LaterLink>
      {hasFinder && <FinderButton />}
      <NewsBell />
      <ThemeSwitch />
    </header>
  );
}

/** What is needed most, within reach of a thumb. */
function PhoneNav({ portal, session }: Omit<FrameProps, 'children'>) {
  const path = usePathname();
  const items = phoneBarOf(portal, session.roles).map(({ href, label, short, icon: Icon }) => ({
    href,
    label: short ?? label,
    icon: <Icon size={24} strokeWidth={1.75} aria-hidden />,
    raised: href === '/studio/workbook',
  }));
  const more = morePageOf(portal);
  const last = more
    ? { href: more, label: 'More', icon: <LayoutGrid size={24} strokeWidth={1.75} aria-hidden /> }
    : {
        href: settingsOf(portal),
        label: 'You',
        icon: <User size={24} strokeWidth={1.75} aria-hidden />,
      };
  const here = sectionHrefOf(path);
  // Every other page of the staff is reached through "More".
  const isListed = items.some(({ href }) => href === here);
  return (
    <div className="md:hidden">
      <BottomNav
        current={more && !isListed ? more : here}
        link={LaterLink}
        items={[...items, last]}
      />
    </div>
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
  return (
    <div className="bg-night flex min-h-dvh flex-col md:flex-row">
      <PhoneBar portal={portal} />
      <nav
        aria-label="Main"
        className="s-card sticky top-4 my-4 ml-4 hidden h-[calc(100dvh-32px)] w-60 shrink-0 flex-col gap-1 overflow-y-auto rounded-[28px] px-3 py-5 md:flex"
      >
        <div className="px-2.5 pb-5">
          <Logo name={portal.name} />
        </div>
        <RailLinks portal={portal} session={session} />
        <div className="mt-auto flex shrink-0 flex-col gap-1">
          <NewsLink />
          <ThemeSwitch inMenu />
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
      <PhoneNav portal={portal} session={session} />
    </div>
  );
}

/** Calm and dense: a dark rail beside the page in every theme. */
function StaffFrame({ portal, session, children }: FrameProps) {
  useEffect(() => {
    const later = setTimeout(() => void prepareForNoConnection(), PREPARE_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, []);
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <PhoneBar portal={portal} />
      <nav
        aria-label="Main"
        data-rail
        className="border-line text-text sticky top-0 z-10 hidden h-dvh w-[244px] shrink-0 flex-col gap-1 overflow-y-auto border-r bg-(--bg-deep) px-3 py-4 [--rail-link-height:48px] md:flex"
      >
        <div className="px-2 pb-4">
          <Logo name={portal.name} />
        </div>
        <FinderButton inMenu />
        <RailLinks portal={portal} session={session} />
        <div className="mt-auto flex shrink-0 flex-col gap-1">
          <NewsLink />
          <ThemeSwitch inMenu />
          <YouLink portal={portal} session={session} />
        </div>
      </nav>
      <main {...PAGE} className="flex min-w-0 flex-1 flex-col pb-28 md:pb-0">
        {children}
      </main>
      <PhoneNav portal={portal} session={session} />
    </div>
  );
}
