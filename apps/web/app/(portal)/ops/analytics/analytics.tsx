'use client';

import { DataTable, ProgressBar, Select, type Column } from '@studio/ui';
import { useState } from 'react';
import { Avatar } from '../../../../components/avatar.tsx';
import { CohortSelect } from '../../../../components/cohort-select.tsx';
import { EmptySection } from '../../../../components/empty-section.tsx';
import { InviteLink } from '../../../../components/invite-link.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { countOf, inKigali } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import {
  cohortsOf,
  getAnalytics,
  getStudents,
  hoursText,
  type Analytics,
} from '../../../../lib/insight.ts';
import { findSection } from '../../../../lib/portals.ts';

const DAY = inKigali({ day: 'numeric', month: 'short' });
const dayOf = (day: string) => DAY.format(new Date(`${day}T12:00:00Z`));

const PERIODS = [
  { value: '4', label: 'Last 4 weeks' },
  { value: '8', label: 'Last 8 weeks' },
  { value: '16', label: 'Last 16 weeks' },
];
const ALL_COURSES = 'all';
const CHART_HEIGHT = 200;
/** With more, the values under each other would touch. */
const MOST_LABELLED = 8;

/** Average hours a student waited, week by week, against the target (FR-ANL-002). */
function ResponseWeeks({ data }: { data: Analytics }) {
  const { weeks, targetHours } = data;
  const top = Math.max(targetHours * 1.25, ...weeks.map(({ averageHours }) => averageHours ?? 0));
  const labelsAll = weeks.length <= MOST_LABELLED;
  const heightOf = (hours: number) => (hours / top) * CHART_HEIGHT;
  return (
    <section aria-labelledby="weeks" className="s-card s-card--flat flex min-w-0 flex-col gap-2">
      <h2 id="weeks" className="s-h3">
        {data.averageHours === null
          ? 'No first responses in these weeks'
          : `A first response takes ${hoursText(data.averageHours)} on average`}
      </h2>
      <p className="s-muted">
        Hours to the first response, by week starting. The target is {targetHours} h
        {data.weekendsPaused && ', and weekends are left out'}.
      </p>
      <div className="relative mt-8">
        <div aria-hidden className="week-target" style={{ bottom: heightOf(targetHours) + 28 }}>
          <span className="s-small s-muted">Target {targetHours} h</span>
        </div>
        <ol className="flex gap-1">
          {weeks.map(({ startsOn, averageHours, answered }, index) => (
            <li
              key={startsOn}
              className="flex min-w-0 flex-1 flex-col items-center"
              title={`${dayOf(startsOn)}: ${hoursText(averageHours)}, ${countOf(answered, 'response')}`}
            >
              <span className="week-plot" style={{ height: CHART_HEIGHT }}>
                {averageHours !== null && (
                  <>
                    {labelsAll && (
                      <span aria-hidden className="text-sm font-bold whitespace-nowrap">
                        {hoursText(averageHours)}
                      </span>
                    )}
                    <span
                      className="week-bar"
                      style={{ height: Math.max(heightOf(averageHours), 2) }}
                    />
                  </>
                )}
              </span>
              <span aria-hidden className="s-small s-muted h-7 pt-1 whitespace-nowrap">
                {(labelsAll || index % 4 === 0) && dayOf(startsOn)}
              </span>
              <span className="sr-only">
                Week of {dayOf(startsOn)}: {hoursText(averageHours)},{' '}
                {countOf(answered, 'response')}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const Coverage = ({ courses }: Pick<Analytics, 'courses'>) => (
  <section aria-labelledby="coverage" className="s-card s-card--flat flex flex-col gap-4">
    <div>
      <h2 id="coverage" className="s-h3">
        Outcomes verified, by course
      </h2>
      <p className="s-muted">Share of all required outcomes, and who has finished</p>
    </div>
    {courses.length === 0 && <p className="s-muted">Nobody is on this course yet.</p>}
    {courses.map(({ code, title, students, completed, required, verified }) => {
      const percent = required > 0 ? Math.round((verified / required) * 100) : 0;
      return (
        <div key={code} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-semibold">{title}</span>
            <strong>{percent}%</strong>
          </div>
          <ProgressBar
            label={`${title}, required outcomes verified`}
            value={verified}
            max={required}
          />
          <p className="s-small s-muted">
            {completed} of {countOf(students, 'student')} finished
          </p>
        </div>
      );
    })}
  </section>
);

const REVIEWER_COLUMNS: Column<Analytics['reviewers'][number]>[] = [
  {
    key: 'reviewer',
    header: 'Reviewer',
    width: '32%',
    render: ({ fullName }) => (
      <span className="flex items-center gap-3">
        <Avatar name={fullName} />
        {fullName}
      </span>
    ),
  },
  {
    key: 'average',
    header: 'Average response',
    align: 'end',
    render: ({ averageHours }) => hoursText(averageHours),
  },
  { key: 'waiting', header: 'Waiting now', align: 'end', render: ({ waiting }) => waiting },
  {
    key: 'closed',
    header: 'Revisions closed',
    align: 'end',
    render: ({ revisionsClosed }) => revisionsClosed,
  },
  {
    key: 'verified',
    header: 'Pieces verified',
    align: 'end',
    render: ({ verified }) => verified,
  },
];

/** How fast staff answer, and how far students are (FR-ANL-002 to 006). */
export function AnalyticsPage() {
  const [weeks, setWeeks] = useState('8');
  const [cohortId, setCohortId] = useState('');
  const [course, setCourse] = useState(ALL_COURSES);
  const roster = useLoaded(getStudents, '');
  const query = new URLSearchParams({
    weeks,
    ...(cohortId && { cohort: cohortId }),
    ...(course !== ALL_COURSES && { course }),
  }).toString();
  const { data, error } = useLoaded(getAnalytics, query);
  const [last, setLast] = useState<Analytics>();
  if (data && data !== last) setLast(data);
  // What was there stays until the answer to another choice comes.
  const shown = data ?? last;
  if (!roster.data || !shown) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={roster.error ?? error} />
      </div>
    );
  }
  const { students } = roster.data;
  const section = findSection('/ops/analytics');
  if (students.length === 0)
    return (
      section && (
        <EmptySection section={section}>
          <InviteLink />
        </EmptySection>
      )
    );
  const courses = [
    ...new Map(students.flatMap((one) => one.courses).map(({ code, title }) => [code, title])),
  ].sort(([one], [other]) => one.localeCompare(other));

  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <h1 className="text-2xl leading-8 font-extrabold">Analytics</h1>
      <div className="flex flex-wrap gap-4">
        <div className="w-full sm:w-[220px]">
          <Select label="Dates" value={weeks} options={PERIODS} onValueChange={setWeeks} />
        </div>
        <CohortSelect cohorts={cohortsOf(students)} value={cohortId} onChange={setCohortId} />
        <div className="w-full sm:w-[320px]">
          <Select
            label="Course"
            value={course}
            options={[
              { value: ALL_COURSES, label: 'All courses' },
              ...courses.map(([code, title]) => ({ value: code, label: title })),
            ]}
            onValueChange={setCourse}
          />
        </div>
      </div>
      <div
        className="flex flex-col gap-6 transition-opacity data-[loading=true]:opacity-60"
        data-loading={!data}
      >
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[3fr_2fr]">
          <ResponseWeeks data={shown} />
          <Coverage courses={shown.courses} />
        </div>
        <section className="s-card s-card--flat flex flex-col gap-3">
          <h2 className="s-h3">Reviewers</h2>
          <DataTable
            label="Work of each reviewer"
            columns={REVIEWER_COLUMNS}
            rows={shown.reviewers}
            rowKey={({ id }) => id}
            minWidth={720}
            empty={<p className="s-muted">No reviews in these weeks.</p>}
          />
        </section>
      </div>
    </div>
  );
}
