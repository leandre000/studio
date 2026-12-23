'use client';

import { Button, DataTable, type Column } from '@studio/ui';
import { CalendarPlus, Radio } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MainLink } from '../../../../components/form-parts.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { useLoaded } from '../../../../lib/hooks.ts';
import {
  audienceOf,
  getLiveSessions,
  MODE_NAMES,
  whenInKigali,
  type LiveSession,
} from '../../../../lib/live.ts';

const PlanDialog = dynamic(async () => (await import('./plan-dialog.tsx')).PlanDialog);

const FACTS: Column<LiveSession>[] = [
  {
    key: 'title',
    header: 'Session',
    render: ({ id, title, canRun }) => (
      <LaterLink href={canRun ? `/ops/live/${id}` : `/ops/learn/live/${id}`} className="staff-link">
        {title}
      </LaterLink>
    ),
  },
  {
    key: 'when',
    header: 'When',
    render: ({ startedAt, startsAt }) => whenInKigali(startedAt ?? startsAt),
  },
  { key: 'for', header: 'For', render: audienceOf },
  { key: 'host', header: 'Host', render: ({ hostName }) => hostName },
];
const COMING: Column<LiveSession>[] = [
  ...FACTS,
  { key: 'mode', header: 'Opens as', render: ({ mode }) => MODE_NAMES[mode] },
];
const FINISHED: Column<LiveSession>[] = [
  ...FACTS,
  {
    key: 'state',
    header: 'State',
    render: ({ status }) => (status === 'cancelled' ? 'Cancelled' : 'Held'),
  },
];

export function LiveSessions() {
  const { data, error } = useLoaded(getLiveSessions, '');
  const [isPlanning, setIsPlanning] = useState(false);
  const router = useRouter();
  if (!data) return <Waking error={error} />;
  const having = (...statuses: LiveSession['status'][]) =>
    data.sessions.filter(({ status }) => statuses.includes(status));
  const finished = having('ended', 'cancelled');
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-[1_1_320px]">
          <h1 className="text-2xl leading-8 font-extrabold">Live sessions</h1>
          <p className="s-muted">Teach, and let the class work on one exercise together.</p>
        </div>
        <Button
          variant={having('live').length > 0 ? 'secondary' : 'primary'}
          icon={<CalendarPlus size={20} strokeWidth={1.75} aria-hidden />}
          onClick={() => {
            setIsPlanning(true);
          }}
        >
          Schedule a session
        </Button>
      </header>
      {having('live').map((session) => {
        const { id, title, hostName, canRun } = session;
        return (
          <section
            key={id}
            data-theme="dark"
            className="text-text flex flex-wrap items-center gap-5 rounded-[20px] bg-(--bg-deep) p-6"
          >
            <Radio size={28} strokeWidth={1.75} aria-hidden className="text-(--link)" />
            <div className="flex-[1_1_240px]">
              <h2 className="s-h3">{title} is live</h2>
              <p className="s-muted">
                {audienceOf(session)}, with {hostName}
              </p>
            </div>
            {canRun ? (
              <MainLink href={`/ops/live/${id}`}>Open the host console</MainLink>
            ) : (
              <MainLink href={`/ops/learn/live/${id}`}>Join</MainLink>
            )}
          </section>
        );
      })}
      <section className="flex flex-col gap-3">
        <h2 className="s-h3">Coming up</h2>
        <DataTable
          label="Sessions that are planned"
          columns={COMING}
          rows={having('scheduled').toReversed()}
          rowKey={({ id }) => id}
          empty={<p className="s-card s-card--flat p-6">Nothing is planned.</p>}
        />
      </section>
      {finished.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="s-h3">Finished</h2>
          <DataTable
            label="Sessions that are over"
            columns={FINISHED}
            rows={finished}
            rowKey={({ id }) => id}
            empty={null}
          />
        </section>
      )}
      {isPlanning && (
        <PlanDialog
          onClose={() => {
            setIsPlanning(false);
          }}
          onSaved={(id) => {
            router.push(`/ops/live/${id}`);
          }}
        />
      )}
    </div>
  );
}
