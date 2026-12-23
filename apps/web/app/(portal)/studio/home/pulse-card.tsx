import { Button, GlassCard, useToast } from '@studio/ui';
import { useState } from 'react';
import { Avatar } from '../../../../components/avatar.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { ApiError, callApi } from '../../../../lib/api.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getPulse, PULSE_HINT } from '../../../../lib/pulse.ts';
import { Cheer } from '../pulse/cheer.tsx';

const FIRST_SHOWN = 3;

/** Good news from the class, once the course lead has opened Pulse (FR-ENG-005). */
export function PulseCard() {
  const { session, update } = usePortalSession();
  const [round, setRound] = useState(0);
  const { data } = useLoaded(getPulse, '', round);
  const toast = useToast();
  if (!data?.isOpen) return null;
  const { appearance } = session;
  if (!data.isOn) {
    const turnOn = async () => {
      try {
        await callApi('PATCH', '/me', { pulse: true });
        update({ appearance: { ...appearance, pulse: true } });
        setRound(round + 1);
      } catch (problem) {
        toast({
          kind: 'problem',
          title: 'That was not saved',
          detail: problem instanceof ApiError ? problem.message : new ApiError().message,
        });
      }
    };
    return (
      <GlassCard
        as="section"
        aria-labelledby="pulse"
        className="flex flex-col items-start gap-3 p-5"
      >
        <h2 id="pulse" className="s-h3">
          Share good news with your class?
        </h2>
        <p className="s-small">{PULSE_HINT}</p>
        <Button
          variant="secondary"
          onClick={() => {
            void turnOn();
          }}
        >
          Turn on Pulse
        </Button>
      </GlassCard>
    );
  }
  return (
    <GlassCard as="section" aria-labelledby="pulse" className="flex flex-col gap-2 p-5">
      <div className="flex items-center justify-between gap-4">
        <h2 id="pulse" className="s-h3">
          Pulse
        </h2>
        {data.wins.length > 0 && (
          <LaterLink href="/studio/pulse" className="flex min-h-12 items-center font-bold">
            See all news
          </LaterLink>
        )}
      </div>
      {data.wins.length === 0 ? (
        <p className="s-small s-muted">The next verified outcome in your class shows up here.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.wins.slice(0, FIRST_SHOWN).map((win) => (
            <li
              key={`${win.enrollmentId} ${win.outcomeId}`}
              className="flex items-center gap-3 leading-[22px]"
            >
              <Avatar name={win.firstName} />
              <span className="min-w-0 flex-1">
                <b>{win.isMine ? 'You' : win.firstName}</b> got “{win.outcome}” verified
              </span>
              <Cheer win={win} isSmall />
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}
