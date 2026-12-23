'use client';

import { Badge, HealthBadge, ProgressBar, StatusBadge, Switch, useToast } from '@studio/ui';
import { ArrowLeft, CircleCheck, PencilLine, RotateCcw, Upload } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '../../../../../components/avatar.tsx';
import { FormError, GhostLink } from '../../../../../components/form-parts.tsx';
import { LaterLink } from '../../../../../components/later-link.tsx';
import { MilestoneSteps } from '../../../../../components/milestone-steps.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { countOf } from '../../../../../lib/courses.ts';
import { useAction, useLoaded } from '../../../../../lib/hooks.ts';
import { getStudent, whyOf, type StudentProfile } from '../../../../../lib/insight.ts';
import { openToClassmates } from '../../../../../lib/peers.ts';
import { momentInKigali } from '../../../../../lib/review.ts';

function Outcomes({ student }: { student: StudentProfile }) {
  return student.courses.map(({ enrollmentId, code, title, required, verified, milestones }) => (
    <section key={enrollmentId} className="s-card s-card--flat flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <h2 className="s-h3">
          {code} {title}
        </h2>
        <p className="s-small s-muted">
          {verified} of {countOf(required, 'required outcome')} verified
        </p>
        <MilestoneSteps milestones={milestones} />
      </header>
      <ul className="divide-line divide-y">
        {student.outcomes
          .filter(({ course }) => course === code)
          .map((outcome) => (
            <li key={outcome.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="s-muted font-mono">{outcome.code}</span>
              <span className="min-w-0 flex-1 font-semibold">{outcome.title}</span>
              {outcome.state === 'empty' ? (
                <span className="s-small s-muted">Not started</span>
              ) : (
                <StatusBadge status={outcome.state} />
              )}
            </li>
          ))}
      </ul>
    </section>
  ));
}

const Workbooks = ({ workbooks }: Pick<StudentProfile, 'workbooks'>) => (
  <section className="s-card s-card--flat flex flex-col gap-4">
    <h2 className="s-h3">Workbooks</h2>
    {workbooks.length === 0 && <p className="s-muted">Has not started to write.</p>}
    {workbooks.map(({ id, course, title, wordCount, wordTarget, updatedAt, toCheck }) => (
      <div key={id} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <LaterLink href={`/ops/cohorts/${id}`} className="staff-link">
            {title}
          </LaterLink>
          <span className="font-mono">
            {wordCount.toLocaleString('en-GB')}
            {wordTarget !== null && ` / ${wordTarget.toLocaleString('en-GB')}`}
          </span>
        </div>
        {wordTarget !== null && (
          <ProgressBar label={`Words in ${title}`} value={wordCount} max={wordTarget} />
        )}
        <p className="s-small s-muted">
          {course}, last changed {momentInKigali(updatedAt)}
        </p>
        {toCheck > 0 && (
          <span>
            <Badge icon={<PencilLine size={16} strokeWidth={1.75} aria-hidden />}>
              {countOf(toCheck, 'comment')} to check
            </Badge>
          </span>
        )}
      </div>
    ))}
  </section>
);

function Draft({ id, title, isOpenToClassmates }: StudentProfile['drafts'][number]) {
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(isOpenToClassmates);
  const { error, run } = useAction(async () => {
    await openToClassmates(id, !isOpen);
    setIsOpen(!isOpen);
    toast({ kind: 'success', title: isOpen ? 'Closed to classmates' : 'Open to classmates' });
  });
  return (
    <li className="py-1">
      <Switch label={title} checked={isOpen} onCheckedChange={run} />
      <FormError>{error?.message}</FormError>
    </li>
  );
}

/** Classmates give feedback on a draft only while the course lead allows it (FR-FDB-005). */
const Drafts = ({ drafts }: Pick<StudentProfile, 'drafts'>) => (
  <section className="s-card s-card--flat flex flex-col gap-2">
    <h2 className="s-h3">Feedback from classmates</h2>
    <p className="s-small s-muted">
      Switch it on for a draft, and the cohort can read it and say what they think. It ends when the
      draft is sent for review.
    </p>
    <ul className="divide-line divide-y">
      {drafts.map((draft) => (
        <Draft key={draft.id} {...draft} />
      ))}
    </ul>
  </section>
);

const EVENTS = {
  sent: { icon: Upload, look: 'text-link', words: (what: string) => `Sent ${what}` },
  verified: {
    icon: CircleCheck,
    look: 'text-(--st-verified)',
    words: (what: string) => `${what} verified`,
  },
  revision_requested: {
    icon: RotateCcw,
    look: 'text-(--st-revision)',
    words: (what: string) => `Change asked for on ${what}`,
  },
};

const History = ({ history, fullName }: Pick<StudentProfile, 'history' | 'fullName'>) => (
  <section className="s-card s-card--flat flex flex-col gap-4">
    <h2 className="s-h3">History</h2>
    {history.length === 0 && <p className="s-muted">Nothing was sent for review yet.</p>}
    <ol className="flex flex-col gap-2">
      {history.map(({ kind, reviewId, title, versionNo, at, by }) => {
        const { icon: Icon, look, words } = EVENTS[kind];
        return (
          <li key={`${reviewId} ${kind}`} className="flex items-center gap-3">
            <Icon size={20} strokeWidth={1.75} aria-hidden className={`shrink-0 ${look}`} />
            <span className="min-w-0">
              <LaterLink href={`/ops/queue?item=${reviewId}`} className="staff-link break-words">
                {words(kind === 'sent' ? `version ${versionNo} of ${title}` : title)}
                <span className="s-small s-muted font-normal">
                  {by ?? fullName}, {momentInKigali(at)}
                </span>
              </LaterLink>
            </span>
          </li>
        );
      })}
    </ol>
  </section>
);

/** One student as staff see them: how far, what they write, and what was decided. */
export function StudentPage({ id }: { id: string }) {
  const { data: student, error } = useLoaded(getStudent, id);
  if (!student) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <div>
        <GhostLink href="/ops/cohorts">
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
          Students
        </GhostLink>
      </div>
      <header className="flex flex-wrap items-center gap-5">
        <Avatar name={student.fullName} large />
        <div className="flex min-w-0 flex-[1_1_280px] flex-col items-start gap-1">
          <h1 className="text-2xl leading-8 font-extrabold break-words">{student.fullName}</h1>
          <HealthBadge health={student.health} />
          <p>{whyOf(student)}</p>
        </div>
      </header>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6">
          <Outcomes student={student} />
        </div>
        <div className="flex flex-col gap-6">
          <Workbooks workbooks={student.workbooks} />
          {student.mayOpenDrafts && <Drafts drafts={student.drafts} />}
        </div>
        <History history={student.history} fullName={student.fullName} />
      </div>
    </div>
  );
}
