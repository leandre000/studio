'use client';

import { DataTable, HealthBadge, type Column } from '@studio/ui';
import { CircleCheck, MessageCircle, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '../../../components/avatar.tsx';
import { CohortSelect } from '../../../components/cohort-select.tsx';
import { EmptySection } from '../../../components/empty-section.tsx';
import { FirstSteps } from '../../../components/first-steps.tsx';
import { MainLink } from '../../../components/form-parts.tsx';
import { LaterLink } from '../../../components/later-link.tsx';
import { MilestoneSteps } from '../../../components/milestone-steps.tsx';
import { Waking } from '../../../components/waking.tsx';
import { useLoaded } from '../../../lib/hooks.ts';
import {
  cohortsOf,
  getAnalytics,
  getStudents,
  hoursText,
  inCohort,
  whyOf,
  type Analytics,
  type Student,
} from '../../../lib/insight.ts';
import { findSection } from '../../../lib/portals.ts';
import { getQueue, timeLeft, type QueueItem } from '../../../lib/review.ts';

const HEALTHS = [
  { health: 'on_track', label: 'On Track', icon: CircleCheck, colour: '--green-400' },
  {
    health: 'needs_conversation',
    label: 'Needs Conversation',
    icon: MessageCircle,
    colour: '--orange-400',
  },
  { health: 'at_risk', label: 'At Risk', icon: TriangleAlert, colour: '--red-400' },
] as const;

const RING = { size: 176, width: 20 };
const RADIUS = (RING.size - RING.width) / 2;
/** Between two parts, in percent of the way round. */
const GAP = 0.8;

function Health({ students }: { students: Student[] }) {
  const parts = HEALTHS.map((one) => ({
    ...one,
    count: students.filter(({ health }) => health === one.health).length,
  }));
  const present = parts.filter(({ count }) => count > 0);
  const shareOf = (count: number) => (count / Math.max(students.length, 1)) * 100;
  return (
    <section aria-labelledby="health" className="s-card s-card--flat flex flex-col gap-5">
      <h2 id="health" className="s-h3">
        Cohort health
      </h2>
      <div className="relative self-center">
        <svg width={RING.size} height={RING.size} aria-hidden className="-rotate-90">
          {present.map(({ health, count, colour }, index) => {
            const start = shareOf(
              present.slice(0, index).reduce((all, part) => all + part.count, 0),
            );
            return (
              <circle
                key={health}
                cx={RING.size / 2}
                cy={RING.size / 2}
                r={RADIUS}
                fill="none"
                stroke={`var(${colour})`}
                strokeWidth={RING.width}
                pathLength={100}
                strokeDasharray={`${shareOf(count) - (present.length > 1 ? GAP : 0)} 100`}
                strokeDashoffset={-start}
              />
            );
          })}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="text-4xl leading-10 font-extrabold">{students.length}</strong>
          <span className="s-small s-muted">{students.length === 1 ? 'student' : 'students'}</span>
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {parts.map(({ health, label, icon: Icon, count, colour }) => (
          <li key={health} className="flex items-center gap-3">
            <Icon size={20} strokeWidth={2} aria-hidden color={`var(${colour})`} />
            <span className="flex-1">{label}</span>
            <strong>{count}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Half a circle, twice as long as the target. */
function ResponseTime({ data }: { data: Analytics | undefined }) {
  const target = data?.targetHours ?? 24;
  const average = data?.averageHours ?? null;
  const share = average === null ? 0 : Math.min(average / (target * 2), 1) * 100;
  const difference = average === null ? 0 : Math.round(Math.abs(target - average));
  const isInside = average !== null && average <= target;
  return (
    <section aria-labelledby="response" className="s-card s-card--flat flex flex-col gap-5">
      <h2 id="response" className="s-h3">
        Time to first response
      </h2>
      <div className="relative self-center">
        <svg viewBox="0 0 220 122" width={220} height={122} aria-hidden>
          <path
            d="M14 110a96 96 0 0 1 192 0"
            fill="none"
            stroke="var(--track)"
            strokeWidth={20}
            strokeLinecap="round"
          />
          {share > 0 && (
            <path
              d="M14 110a96 96 0 0 1 192 0"
              fill="none"
              stroke="var(--blue-500)"
              strokeWidth={20}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${share} 200`}
            />
          )}
          <path d="M110 0v30" stroke="var(--text)" strokeWidth={3} />
        </svg>
        <p className="absolute inset-x-0 bottom-0 text-center text-3xl leading-9 font-extrabold">
          {data ? hoursText(average) : ''}
        </p>
      </div>
      <p className="text-center">
        {average !== null && (
          <strong className="block">
            {difference === 0
              ? 'Right at the target.'
              : `${difference} h ${isInside ? 'inside' : 'over'} the target.`}
          </strong>
        )}
        <span className="s-muted">
          The mark shows {target} hours. Average of the last four weeks
          {data?.weekendsPaused && ', without weekends'}.
        </span>
      </p>
    </section>
  );
}

const LONGEST_SHOWN = 4;

function LongestWaiting({ items }: { items: QueueItem[] | undefined }) {
  return (
    <section aria-labelledby="waiting" className="s-card s-card--flat flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="waiting" className="s-h3">
          Waiting longest
        </h2>
        <MainLink href="/ops/queue">Open the queue</MainLink>
      </div>
      {items?.length === 0 && <p className="s-muted">Nobody waits for a first answer.</p>}
      <ul className="divide-line divide-y">
        {items?.slice(0, LONGEST_SHOWN).map(({ id, student, title, minutesLeft, standing }) => (
          <li key={id} className="flex items-center gap-3 py-3">
            <Avatar name={student.fullName} />
            <span className="min-w-0 flex-1">
              <LaterLink href={`/ops/queue?item=${id}`} className="staff-link break-words">
                {title}
                <span className="s-small s-muted font-normal">{student.fullName}</span>
              </LaterLink>
            </span>
            <span
              className={`font-mono font-semibold ${
                standing === 'late'
                  ? 'text-(--st-revision)'
                  : standing === 'at_risk'
                    ? 'text-(--st-review)'
                    : ''
              }`}
            >
              {timeLeft(minutesLeft)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Totals({ data }: { data: Analytics }) {
  const totals = [
    { label: 'words written', value: data.words },
    { label: 'pieces of evidence', value: data.files },
    {
      label: 'outcomes verified',
      value: data.courses.reduce((all, { verified }) => all + verified, 0),
    },
    { label: 'waiting for review', value: data.waiting },
  ];
  return (
    <section aria-label="Totals" className="s-card s-card--flat">
      <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        {totals.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="s-muted">{label}</dt>
            <dd className="text-3xl leading-10 font-extrabold">{value.toLocaleString('en-GB')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const TALK_COLUMNS: Column<Student>[] = [
  {
    key: 'student',
    header: 'Student',
    width: '26%',
    render: ({ id, fullName }) => (
      <span className="flex items-center gap-3">
        <Avatar name={fullName} />
        <LaterLink href={`/ops/students/${id}`} className="staff-link">
          {fullName}
        </LaterLink>
      </span>
    ),
  },
  {
    key: 'health',
    header: 'Health',
    width: '20%',
    render: ({ health }) => <HealthBadge health={health} />,
  },
  { key: 'why', header: 'Why', width: '36%', render: whyOf },
  {
    key: 'milestones',
    header: 'Milestones',
    render: ({ courses }) => (
      <span className="flex flex-col gap-2">
        {courses.map(({ enrollmentId, milestones }) => (
          <MilestoneSteps key={enrollmentId} milestones={milestones} />
        ))}
      </span>
    ),
  },
];

/** The first page of staff: who and what needs them now (FR-ANL-001 to 003). */
export function Overview() {
  const [cohortId, setCohortId] = useState('');
  const roster = useLoaded(getStudents, '');
  const counted = useLoaded(getAnalytics, `weeks=4${cohortId && `&cohort=${cohortId}`}`);
  const queue = useLoaded(getQueue, 'state=waiting');
  if (!roster.data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={roster.error} />
      </div>
    );
  }
  const section = findSection('/ops');
  if (roster.data.students.length === 0)
    return (
      section && (
        <EmptySection section={section}>
          <FirstSteps />
        </EmptySection>
      )
    );
  const cohorts = cohortsOf(roster.data.students);
  const students = inCohort(roster.data.students, cohortId);
  const known = new Set(students.map(({ id }) => id));
  const worst = ['at_risk', 'needs_conversation'].flatMap((health) =>
    students.filter((student) => student.health === health),
  );
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl leading-8 font-extrabold">
          {cohorts.length === 1 ? cohorts[0]?.name : 'Your cohorts'}
        </h1>
        <CohortSelect cohorts={cohorts} value={cohortId} onChange={setCohortId} />
      </header>
      <FirstSteps />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Health students={students} />
        <ResponseTime data={counted.data} />
        <LongestWaiting
          items={queue.data?.items.filter(({ student }) => !cohortId || known.has(student.id))}
        />
      </div>
      {counted.data && <Totals data={counted.data} />}
      <section className="s-card s-card--flat flex flex-col gap-3">
        <h2 className="s-h3">Worth a conversation</h2>
        <DataTable
          label="Students worth a conversation"
          columns={TALK_COLUMNS}
          rows={worst}
          rowKey={({ id }) => id}
          minWidth={820}
          empty={<p className="s-muted">Everybody is on track.</p>}
        />
      </section>
    </div>
  );
}
