'use client';

import type { PaperStatus } from '@studio/shared';
import { Button, StatusBadge, useToast, type WorkStatus } from '@studio/ui';
import { ArrowLeft } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useNews } from '../../../../components/news.tsx';
import { Paper } from '../../../../components/paper.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getPapers, readPaper, wholeDay, type StaffPaper } from '../../../../lib/publishing.ts';
import { Approve } from './approve.tsx';

const WAITING: readonly PaperStatus[] = ['pending_approval', 'checking'];
const STATES: Record<PaperStatus, { look: WorkStatus; label: string }> = {
  rendering: { look: 'draft', label: 'Being prepared' },
  pending_approval: { look: 'under_review', label: 'Waiting for approval' },
  checking: { look: 'under_review', label: 'Copy without a name' },
  returned: { look: 'revision_needed', label: 'Sent back for a change' },
  approved: { look: 'verified', label: 'Approved, not public' },
  published: { look: 'verified', label: 'Public' },
  revoked: { look: 'draft', label: 'Taken back' },
};

function List({
  title,
  papers,
  openId,
  onOpen,
}: {
  title: string;
  papers: StaffPaper[];
  openId: string | undefined;
  onOpen: (id: string) => void;
}) {
  if (papers.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="px-4 pt-5 pb-2 font-bold">{title}</h2>
      <ul className="divide-line divide-y">
        {papers.map((paper) => (
          <li key={paper.id}>
            <button
              type="button"
              className="queue-row"
              aria-current={paper.id === openId || undefined}
              onClick={() => {
                onOpen(paper.id);
              }}
            >
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="font-bold break-words">{paper.title}</span>
                <span className="s-small s-muted break-words">
                  {paper.author}, sent {wholeDay(paper.sentAt)}
                </span>
                {paper.status !== 'pending_approval' && (
                  <StatusBadge status={STATES[paper.status].look}>
                    {STATES[paper.status].label}
                  </StatusBadge>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One paper, exactly as its readers would get it. */
function Reading({ paper }: { paper: StaffPaper }) {
  const { data, error } = useLoaded(readPaper, paper.id);
  if (!data) return <Waking error={error} />;
  return (
    <div className="desk">
      <Paper paper={data} byline=", RCIL research trainee" />
    </div>
  );
}

/** Papers of the cohorts somebody leads. A reviewer has no part in them (FR-PUB-003). */
export function Publications() {
  const { looks, read } = useNews();
  const toast = useToast();
  const [openId, setOpenId] = useState(useSearchParams().get('paper') ?? undefined);
  const [round, setRound] = useState(0);
  const { data: papers, error } = useLoaded(getPapers, '', round + looks);
  if (!papers) return <Waking error={error} />;
  const waiting = papers.filter(({ status }) => WAITING.includes(status));
  const others = papers.filter(({ status }) => !WAITING.includes(status));
  const open = papers.find(({ id }) => id === openId);
  const show = (id: string | undefined) => {
    setOpenId(id);
    scrollTo(0, 0);
    if (id) void read({ paperId: id });
  };
  return (
    <>
      <header className="border-line flex min-h-[72px] flex-wrap items-center gap-4 border-b px-5 md:px-7">
        <h1 className="text-2xl leading-8 font-extrabold">Publications</h1>
      </header>
      {papers.length === 0 ? (
        <div className="flex flex-col gap-1 px-5 py-6 md:px-7">
          <h2 className="s-h3">Nothing to approve</h2>
          <p className="s-muted">
            Students can send in a paper once every outcome of a course is verified.
          </p>
        </div>
      ) : (
        <div className="queue" data-open={open ? '' : undefined}>
          <div className="queue__list">
            {waiting.length === 0 && <p className="s-muted p-4">Nothing waits for approval.</p>}
            <List title="Waiting for approval" papers={waiting} openId={openId} onOpen={show} />
            <List title="Decided" papers={others} openId={openId} onOpen={show} />
          </div>
          {open ? (
            <>
              {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard users need focus here to scroll */}
              <div className="queue__work" role="region" aria-label="The paper" tabIndex={0}>
                <div className="lg:hidden">
                  <Button
                    variant="ghost"
                    icon={<ArrowLeft size={20} strokeWidth={1.75} aria-hidden />}
                    onClick={() => {
                      show(undefined);
                    }}
                  >
                    All papers
                  </Button>
                </div>
                <Reading paper={open} />
              </div>
              <Approve
                key={open.id}
                paper={open}
                onChanged={() => {
                  setRound((before) => before + 1);
                }}
                onDone={(done) => {
                  toast({ kind: 'success', title: done });
                  show(undefined);
                  setRound((before) => before + 1);
                }}
              />
            </>
          ) : (
            <p className="s-muted hidden p-7 lg:block">Open a paper from the list to read it.</p>
          )}
        </div>
      )}
    </>
  );
}
