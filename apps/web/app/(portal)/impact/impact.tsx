'use client';

import { Button, ProgressBar } from '@studio/ui';
import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import '../../../components/paper.css';
import { LaterLink } from '../../../components/later-link.tsx';
import { Scene } from '../../../components/scene.tsx';
import { useChange } from '../../../components/use-change.ts';
import { Waking } from '../../../components/waking.tsx';
import { countOf } from '../../../lib/courses.ts';
import { useLoaded } from '../../../lib/hooks.ts';
import { monthOf } from '../../../lib/publishing.ts';
import { downloadReport, getImpact, periodOf, type Impact } from '../../../lib/reports.ts';

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function Total({ value, children }: { value: string; children: ReactNode }) {
  return (
    <li className="flex flex-col">
      <strong className="text-5xl leading-none font-extrabold">{value}</strong>
      <span className="mt-2 max-w-[220px]">{children}</span>
    </li>
  );
}

function headline({ trainees, papersPublished }: Impact): string {
  if (trainees === 0) return 'The first cohort is about to start';
  const who = countOf(trainees, 'young researcher');
  return papersPublished > 0 ? `${who} doing checked, published work` : `${who} doing checked work`;
}

/** What the programme reached, in totals, and the work whose authors agreed (FR-PUB-008). */
export function ImpactPage() {
  const { data, error } = useLoaded(getImpact, '');
  const { run } = useChange(() => undefined);
  if (!data) return <Waking error={error} />;
  const { impact, reports } = data;
  const {
    trainees,
    finished,
    outcomesVerified,
    papersPublished,
    papersUsed,
    cohorts,
    papers,
    portfolios,
  } = impact;
  return (
    <>
      <header className="bg-sky relative overflow-hidden px-5 pt-12 pb-[210px] md:px-12">
        <Scene className="absolute inset-x-0 bottom-0 h-[220px] w-full" />
        <h1 className="s-display relative max-w-[760px]">{headline(impact)}</h1>
      </header>
      <div className="flex max-w-[1180px] flex-col gap-14 px-5 py-10 md:px-12">
        <ul
          className={`grid gap-8 ${papersUsed > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}
          aria-label="Totals"
        >
          <Total value={outcomesVerified.toLocaleString('en-GB')}>
            {outcomesVerified === 1 ? 'outcome' : 'outcomes'} verified by RCIL staff
          </Total>
          <Total value={papersPublished.toLocaleString('en-GB')}>
            {papersPublished === 1 ? 'paper' : 'papers'} published
          </Total>
          <Total value={`${percent(finished, trainees)}%`}>
            of trainees finished at least one course
          </Total>
          {papersUsed > 0 && (
            <Total value={papersUsed.toLocaleString('en-GB')}>
              {papersUsed === 1 ? 'paper' : 'papers'} used in RCIL briefs and community work
            </Total>
          )}
        </ul>
        <div className="flex flex-wrap gap-x-16 gap-y-12">
          <section aria-labelledby="work" className="min-w-0 flex-[1_1_min(420px,100%)]">
            <h2 id="work" className="s-h2">
              Read their work
            </h2>
            {papers.length === 0 && (
              <p className="s-muted mt-2">
                Papers appear here when their authors choose to show them.
              </p>
            )}
            <ul className="divide-line divide-y">
              {papers.map(({ title, author, course, publishedAt, path }) => (
                <li key={path} className="py-5">
                  <LaterLink
                    href={path}
                    className="paper-link flex min-h-12 items-center break-words"
                  >
                    {title}
                  </LaterLink>
                  <p className="s-muted">
                    {author}. {course.title}, {monthOf(publishedAt)}
                  </p>
                </li>
              ))}
            </ul>
            {portfolios.length > 0 && (
              <>
                <h3 className="s-h3 mt-6">Portfolios</h3>
                <ul className="mt-2 flex flex-wrap gap-x-6">
                  {portfolios.map(({ name, path }) => (
                    <li key={path}>
                      <LaterLink
                        href={path}
                        className="text-link flex min-h-12 min-w-12 items-center font-bold"
                      >
                        {name}
                      </LaterLink>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <div className="flex min-w-0 flex-[1_1_min(340px,100%)] flex-col gap-12">
            {cohorts.length > 0 && (
              <section aria-labelledby="cohorts" className="flex flex-col gap-5">
                <h2 id="cohorts" className="s-h3">
                  Trainees who finished a course, by cohort
                </h2>
                {cohorts.map((cohort) => (
                  <div key={cohort.name} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="min-w-0 font-semibold break-words">{cohort.name}</span>
                      <span>
                        {cohort.finished} of {cohort.trainees}
                      </span>
                    </div>
                    <ProgressBar
                      label={`${cohort.name}, trainees who finished a course`}
                      value={cohort.finished}
                      max={cohort.trainees}
                      valueText={`${cohort.finished} of ${cohort.trainees}`}
                    />
                  </div>
                ))}
              </section>
            )}
            <section aria-labelledby="reports" className="flex flex-col gap-4">
              <h2 id="reports" className="s-h3">
                Your reports
              </h2>
              {reports.length === 0 && (
                <p className="s-muted">Reports that RCIL shares with you appear here.</p>
              )}
              <ul className="flex flex-col gap-6">
                {reports.map((report) => (
                  <li key={report.id} className="flex flex-col items-start gap-3">
                    <p>
                      <strong className="block break-words">{report.title}</strong>
                      <span className="s-small s-muted">
                        {report.cohort ?? 'All cohorts'}, {periodOf(report)}
                      </span>
                    </p>
                    <span className="flex flex-wrap gap-3">
                      {(['pdf', 'csv'] as const).map((kind) => (
                        <Button
                          key={kind}
                          variant={kind === 'pdf' ? 'primary' : 'secondary'}
                          icon={<Download size={20} strokeWidth={1.75} aria-hidden />}
                          aria-label={`${kind === 'pdf' ? 'Download the report' : 'CSV'}: ${report.title}`}
                          onClick={() => {
                            run(() => downloadReport(report.id, kind));
                          }}
                        >
                          {kind === 'pdf' ? 'Download the report' : 'CSV'}
                        </Button>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
        <p className="s-small s-muted">
          {impact.since && `Totals since ${monthOf(impact.since)}. `}No drafts, names or contact
          details are shown without the author’s consent.
        </p>
      </div>
    </>
  );
}
