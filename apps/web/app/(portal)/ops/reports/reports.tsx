'use client';

import { can } from '@studio/shared';
import {
  Button,
  Checkbox,
  DataTable,
  Dialog,
  Input,
  Select,
  useToast,
  type Column,
} from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { useChange } from '../../../../components/use-change.ts';
import { Waking } from '../../../../components/waking.tsx';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { cohortsOf, getStudents } from '../../../../lib/insight.ts';
import { wholeDay } from '../../../../lib/publishing.ts';
import {
  downloadReport,
  getReports,
  makeReport,
  periodOf,
  releaseReport,
  type ReportList,
  type StaffReport,
} from '../../../../lib/reports.ts';

const ALL = 'all';
const loadCohorts = async () => cohortsOf((await getStudents()).students);

function NewReport({ mayCoverAll, onMade }: { mayCoverAll: boolean; onMade: () => void }) {
  const { data: cohorts, error: loadError } = useLoaded(loadCohorts, '');
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  // Most course leads have one cohort, and then there is nothing to choose.
  const only = !mayCoverAll && cohorts?.length === 1 ? cohorts[0]?.id : undefined;
  const cohort = chosen || only || (mayCoverAll ? ALL : '');
  const { pending, error, onSubmit } = useAction(async () => {
    await makeReport({ title, cohortId: cohort === ALL ? null : cohort, startsOn, endsOn });
    setTitle('');
    onMade();
  });
  return (
    <section aria-labelledby="new" className="s-card s-card--flat max-w-[760px]">
      <form noValidate className="flex flex-col gap-5" onSubmit={onSubmit}>
        <h2 id="new" className="s-h3">
          New report
        </h2>
        <Input
          label="Name"
          hint="Such as “Funder summary, July to September”"
          value={title}
          maxLength={200}
          error={error?.field('title')}
          onChange={({ target }) => {
            setTitle(target.value);
          }}
        />
        <Select
          label="Cohort"
          value={cohort}
          error={error?.field('cohortId') && 'Choose a cohort'}
          {...(!mayCoverAll &&
            cohorts?.length === 0 && { disabledReason: 'None of your cohorts has students yet' })}
          options={[
            ...(mayCoverAll ? [{ value: ALL, label: 'All cohorts' }] : []),
            ...(cohorts ?? []).map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onValueChange={setChosen}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Input
            label="First day"
            type="date"
            value={startsOn}
            error={error?.field('startsOn')}
            onChange={({ target }) => {
              setStartsOn(target.value);
            }}
          />
          <Input
            label="Last day"
            type="date"
            value={endsOn}
            error={error?.field('endsOn')}
            onChange={({ target }) => {
              setEndsOn(target.value);
            }}
          />
        </div>
        <FormError>{error?.summary ?? loadError?.message}</FormError>
        <div className="flex flex-col items-start gap-3">
          <Button type="submit" variant="primary" loading={pending}>
            Create the report
          </Button>
          <p className="s-small s-muted">
            You get a PDF, and a CSV file for a spreadsheet. It holds totals only. No drafts and no
            student names.
          </p>
        </div>
      </form>
    </section>
  );
}

function ReleaseDialog({
  report,
  funders,
  onChanged,
  onClose,
}: {
  report: StaffReport;
  funders: ReportList['funders'];
  onChanged: () => void;
  onClose: () => void;
}) {
  const { run } = useChange(onChanged);
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Who can see it?"
      description={`These funders find ${report.title} on their own page, and can download it.`}
      actions={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {funders.length === 0 && <p>Nobody has the role of funder yet. Invite them under People.</p>}
      {funders.map(({ id, fullName }) => (
        <Checkbox
          key={id}
          label={fullName}
          checked={report.releasedTo.some((funder) => funder.id === id)}
          onCheckedChange={(isReleased) => {
            run(() => releaseReport(report.id, id, isReleased));
          }}
        />
      ))}
    </Dialog>
  );
}

export function Reports() {
  const isAdmin = can(usePortalSession().session.roles, 'report.release');
  const toast = useToast();
  const [round, setRound] = useState(0);
  const [releasing, setReleasing] = useState<string>();
  const { data, error } = useLoaded(getReports, '', round);
  const { run } = useChange(() => undefined);
  if (!data) return <Waking error={error} />;
  const reload = () => {
    setRound((before) => before + 1);
  };
  const open = data.reports.find(({ id }) => id === releasing);
  const columns: Column<StaffReport>[] = [
    { key: 'title', header: 'Report', width: '28%', render: ({ title }) => title },
    {
      key: 'covers',
      header: 'Covers',
      render: (report) => (
        <>
          {report.cohort ?? 'All cohorts'}
          <span className="s-small s-muted block">{periodOf(report)}</span>
        </>
      ),
    },
    { key: 'made', header: 'Made', render: ({ createdAt }) => wholeDay(createdAt) },
    ...(isAdmin
      ? [
          {
            key: 'funders',
            header: 'Funders who can see it',
            render: ({ id, title, releasedTo }: StaffReport) => {
              const names = releasedTo.map(({ fullName }) => fullName).join(', ') || 'Nobody yet';
              return (
                <Button
                  variant="ghost"
                  aria-label={`${names}. Choose who can see ${title}`}
                  onClick={() => {
                    setReleasing(id);
                  }}
                >
                  {names}
                </Button>
              );
            },
          },
        ]
      : []),
    {
      key: 'download',
      header: 'Download',
      hideHeader: true,
      render: ({ id, title }) => (
        <span className="flex gap-2">
          {(['pdf', 'csv'] as const).map((kind) => (
            <Button
              key={kind}
              aria-label={`${kind.toUpperCase()} of ${title}`}
              onClick={() => {
                run(() => downloadReport(id, kind));
              }}
            >
              {kind.toUpperCase()}
            </Button>
          ))}
        </span>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header>
        <h1 className="text-2xl leading-8 font-extrabold">Reports</h1>
        <p className="s-muted">For accreditation and for funders.</p>
      </header>
      <NewReport
        mayCoverAll={isAdmin}
        onMade={() => {
          toast({ kind: 'success', title: 'Your report is ready' });
          reload();
        }}
      />
      <section aria-labelledby="ready" className="flex min-w-0 flex-col gap-3">
        <h2 id="ready" className="s-h3">
          Ready to download
        </h2>
        <DataTable
          label="Reports"
          columns={columns}
          rows={data.reports}
          rowKey={({ id }) => id}
          empty={<p className="s-muted">What you create appears here.</p>}
          minWidth={860}
        />
      </section>
      {open && (
        <ReleaseDialog
          report={open}
          funders={data.funders}
          onChanged={reload}
          onClose={() => {
            setReleasing(undefined);
          }}
        />
      )}
    </div>
  );
}
