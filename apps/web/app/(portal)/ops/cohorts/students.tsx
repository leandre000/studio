'use client';

import { can } from '@studio/shared';
import { Badge, Button, DataTable, HealthBadge, Tabs, type Column } from '@studio/ui';
import { PencilLine } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '../../../../components/avatar.tsx';
import { CohortSelect } from '../../../../components/cohort-select.tsx';
import { EmptySection } from '../../../../components/empty-section.tsx';
import { InviteLink } from '../../../../components/invite-link.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { MilestoneSteps } from '../../../../components/milestone-steps.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { countOf, dayInKigali } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { cohortsOf, getStudents, inCohort, whyOf, type Student } from '../../../../lib/insight.ts';
import { findSection } from '../../../../lib/portals.ts';
import { PulseSwitches } from './pulse-switches.tsx';
import { getAssignedSections, type AssignedSection } from '../../../../lib/workbook.ts';

const COLUMNS: Column<Student>[] = [
  {
    key: 'student',
    header: 'Student',
    width: '24%',
    render: ({ id, fullName, toCheck }) => (
      <span className="flex items-center gap-3">
        <Avatar name={fullName} />
        <span className="flex flex-col items-start gap-1">
          <LaterLink href={`/ops/students/${id}`} className="staff-link">
            {fullName}
          </LaterLink>
          {toCheck > 0 && (
            <Badge icon={<PencilLine size={16} strokeWidth={1.75} aria-hidden />}>
              {countOf(toCheck, 'comment')} to check
            </Badge>
          )}
        </span>
      </span>
    ),
  },
  {
    key: 'health',
    header: 'Health',
    width: '18%',
    render: ({ health }) => <HealthBadge health={health} />,
  },
  { key: 'why', header: 'Why', width: '26%', render: whyOf },
  {
    key: 'milestones',
    header: 'Milestones',
    width: '20%',
    render: ({ courses }) => (
      <span className="flex flex-col gap-2">
        {courses.map(({ enrollmentId, code, milestones }) => (
          <span key={enrollmentId} className="flex flex-col gap-1">
            <span className="s-small s-muted">{code}</span>
            <MilestoneSteps milestones={milestones} />
          </span>
        ))}
      </span>
    ),
  },
  {
    key: 'wrote',
    header: 'Last wrote',
    render: ({ lastWroteAt }) => (lastWroteAt ? dayInKigali(lastWroteAt) : 'Not yet'),
  },
];

const GROUPS = [
  { value: 'all', label: 'All' },
  { value: 'on_track', label: 'On Track' },
  { value: 'needs_conversation', label: 'Needs Conversation' },
  { value: 'at_risk', label: 'At Risk' },
] as const;

const FIRST_SHOWN = 25;

/** Administrators read every workbook, so nobody gives them one. */
const NOTHING_GIVEN = (): Promise<{ sections: AssignedSection[] }> =>
  Promise.resolve({ sections: [] });

function StudentTable({ label, students }: { label: string; students: Student[] }) {
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? students : students.slice(0, FIRST_SHOWN);
  return (
    <div className="s-card s-card--flat flex flex-col gap-3">
      <DataTable
        label={label}
        columns={COLUMNS}
        rows={shown}
        rowKey={({ id }) => id}
        minWidth={900}
        empty={<p className="s-muted">Nobody here right now.</p>}
      />
      {shown.length < students.length && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="s-muted">
            {shown.length} of {students.length} shown
          </span>
          <Button
            variant="ghost"
            onClick={() => {
              setShowsAll(true);
            }}
          >
            Show all {students.length}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Sections from any cohort that somebody was asked to read (FR-WBK-009). */
const GivenSections = ({ sections }: { sections: AssignedSection[] }) => (
  <section className="s-card s-card--flat flex flex-col gap-2">
    <h2 className="s-h3">Given to you</h2>
    <ul className="divide-line divide-y">
      {sections.map(({ id, workbookId, title, moduleTitle, courseCode, student, wordCount }) => (
        <li key={id}>
          <LaterLink href={`/ops/cohorts/${workbookId}?comments=${id}`} className="staff-link">
            {moduleTitle}: {title}
            <span className="s-small s-muted font-normal">
              {student}, {courseCode}, {countOf(wordCount, 'word')}
            </span>
          </LaterLink>
        </li>
      ))}
    </ul>
  </section>
);

/** Whom somebody looks after, and who might need a talk (FR-ANL-001, FR-MIL-003). */
export function Students() {
  const { data, error } = useLoaded(getStudents, '');
  const { roles } = usePortalSession().session;
  const mayComment = can(roles, 'workbook.comment');
  const { data: given } = useLoaded(mayComment ? getAssignedSections : NOTHING_GIVEN, '');
  const [cohortId, setCohortId] = useState('');
  if (!data || !given) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const section = findSection('/ops/cohorts');
  const sections = given.sections.length > 0 && <GivenSections sections={given.sections} />;
  if (data.students.length === 0) {
    return sections ? (
      <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
        <h1 className="text-2xl leading-8 font-extrabold">Students</h1>
        {sections}
      </div>
    ) : (
      section && (
        <EmptySection section={section}>
          <InviteLink />
        </EmptySection>
      )
    );
  }
  const cohorts = cohortsOf(data.students);
  const students = inCohort(data.students, cohortId);
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-8 font-extrabold">Students</h1>
          {cohorts.length === 1 && <p className="s-muted">{cohorts[0]?.name}</p>}
        </div>
        <CohortSelect cohorts={cohorts} value={cohortId} onChange={setCohortId} />
      </header>
      {sections}
      <Tabs
        label="How they are doing"
        tabs={GROUPS.map(({ value, label }) => {
          const group =
            value === 'all' ? students : students.filter(({ health }) => health === value);
          return {
            value,
            label: `${label} ${group.length}`,
            content: <StudentTable key={cohortId} label={`${label} students`} students={group} />,
          };
        })}
      />
      {can(roles, 'pulse.open') && <PulseSwitches cohortId={cohortId} />}
    </div>
  );
}
