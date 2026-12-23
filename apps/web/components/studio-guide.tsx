import { Button, GuideOrb, IconButton } from '@studio/ui';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  isQuiet,
  nextNudge,
  nudgesFor,
  rememberSaid,
  saidBefore,
  snooze,
  wake,
  type Nudge,
} from '../lib/guide.ts';
import { getDashboard, getEngagement } from '../lib/home.ts';
import { MainLink } from './form-parts.tsx';

const thingsToSay = async () =>
  nudgesFor(...(await Promise.all([getDashboard(), getEngagement()])));

/**
 * The orb in the corner of wide screens (FR-ENG-006). It speaks by itself twice a session at
 * most, and answers when it is asked. On Home the guide stands in the landscape instead.
 */
export function StudioGuide({ userId, here }: { userId: string; here: string }) {
  const [said, setSaid] = useState<{ here: string; nudge: Nudge | undefined }>();
  const orb = useRef<HTMLButtonElement>(null);
  // What it said on the page before this one is over.
  const open = said?.here === here ? said : undefined;

  useEffect(() => {
    if (isQuiet(userId)) return;
    let isCurrent = true;
    thingsToSay()
      .then((nudges) => {
        const before = saidBefore(userId);
        const nudge = nextNudge(nudges, before, here);
        if (!isCurrent || !nudge) return;
        rememberSaid(userId, [...before, nudge.id]);
        setSaid({ here, nudge });
      })
      // Whatever is wrong, the page itself says so.
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [userId, here]);

  const close = () => {
    setSaid(undefined);
    orb.current?.focus();
  };
  const ask = () => {
    if (open) {
      close();
      return;
    }
    wake(userId);
    thingsToSay()
      .then((nudges) => {
        setSaid({ here, nudge: nudges.find(({ href }) => href !== here) });
      })
      .catch(() => undefined);
  };

  return (
    <aside
      aria-label="Studio Guide"
      className="pointer-events-none fixed right-6 bottom-6 z-20 hidden max-w-[560px] items-end gap-3 md:flex"
    >
      <div role="status" className="min-w-0">
        {open && (
          <div className="s-card pointer-events-auto flex items-start gap-2 bg-(--raised) p-4 pl-5">
            <div className="flex flex-col items-start gap-3 py-2">
              <p>{open.nudge?.text ?? 'Nothing is waiting for you here.'}</p>
              {open.nudge && (
                <div className="flex flex-wrap items-center gap-2">
                  <MainLink href={open.nudge.href}>{open.nudge.action}</MainLink>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      snooze(userId);
                      close();
                    }}
                  >
                    Tomorrow is fine
                  </Button>
                </div>
              )}
            </div>
            <IconButton label="Close" onClick={close}>
              <X size={20} aria-hidden />
            </IconButton>
          </div>
        )}
      </div>
      <button
        ref={orb}
        type="button"
        aria-label="Ask the Studio Guide"
        aria-expanded={open !== undefined}
        className="pointer-events-auto grid shrink-0 cursor-pointer rounded-full"
        onClick={ask}
      >
        <GuideOrb />
      </button>
    </aside>
  );
}
