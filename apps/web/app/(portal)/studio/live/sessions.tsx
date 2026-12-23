'use client';

import { Radio } from 'lucide-react';
import { MainLink } from '../../../../components/form-parts.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Scene } from '../../../../components/scene.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { dayInKigali } from '../../../../lib/courses.ts';
import { usePolled } from '../../../../lib/hooks.ts';
import { getLiveSessions, whenInKigali, type LiveSession } from '../../../../lib/live.ts';

const LOOK_AGAIN_MS = 15_000;
const pace = () => LOOK_AGAIN_MS;
const MOST_FINISHED = 10;

function LiveNow({ session }: { session: LiveSession }) {
  return (
    <div className="s-card flex flex-wrap items-center gap-x-8 gap-y-4 p-6">
      <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
        <p className="flex items-center gap-2 font-bold text-(--link)">
          <Radio size={20} strokeWidth={1.75} aria-hidden />
          Live now
        </p>
        <h2 className="text-2xl leading-8 font-extrabold break-words">{session.title}</h2>
        <p>With {session.hostName}. Write along. Only you decide whether you share.</p>
      </div>
      <MainLink href={`/studio/live/${session.id}`}>Join live session</MainLink>
    </div>
  );
}

function SessionRow({ session, when }: { session: LiveSession; when: string }) {
  return (
    <li className="s-card s-card--flat px-5 py-3">
      <LaterLink href={`/studio/live/${session.id}`} className="staff-link w-full break-words">
        {session.title}
        <span className="s-small s-muted font-normal">
          {when}, with {session.hostName}
        </span>
      </LaterLink>
    </li>
  );
}

export function LiveSessions() {
  const { data, error } = usePolled(getLiveSessions, '', pace);
  if (!data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const having = (status: LiveSession['status']) =>
    data.sessions.filter((session) => session.status === status);
  const live = having('live');
  const next = having('scheduled').toReversed();
  const finished = having('ended').slice(0, MOST_FINISHED);
  return (
    <div className="flex flex-col gap-8 pb-12 md:p-4 md:pl-6">
      <section className="bg-sky relative overflow-hidden px-5 pt-10 pb-56 md:rounded-[28px] md:px-9">
        <Scene className="absolute inset-x-0 bottom-0 h-[220px] w-full" />
        <div className="relative flex max-w-[800px] flex-col gap-6">
          <h1 className="s-display">Live sessions</h1>
          {live.map((session) => (
            <LiveNow key={session.id} session={session} />
          ))}
          {live.length === 0 && (
            <p className="bubble self-start">
              No class is live now. When one starts, this page says so.
            </p>
          )}
        </div>
      </section>
      <div className="grid items-start gap-8 px-5 md:grid-cols-[3fr_2fr] md:px-0">
        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="s-h2">Next for your cohort</h2>
          {next.length === 0 && <p className="s-muted">Nothing is planned yet.</p>}
          <ul className="flex flex-col gap-3">
            {next.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                when={whenInKigali(session.startsAt)}
              />
            ))}
          </ul>
        </section>
        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="s-h2">If you missed one</h2>
          <p className="s-muted">Sessions are never recorded. The exercise and the files stay.</p>
          <ul className="flex flex-col gap-3">
            {finished.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                when={dayInKigali(session.startedAt ?? session.startsAt)}
              />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
