'use client';

import type { ArtifactStatus } from '@studio/shared';
import { Button, useToast } from '@studio/ui';
import { Info, Upload } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MainLink } from '../../../../components/form-parts.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { ApiError } from '../../../../lib/api.ts';
import { getPathway } from '../../../../lib/courses.ts';
import {
  getBoard,
  problemWith,
  sendFile,
  startReplacement,
  type Board,
  type Evidence,
} from '../../../../lib/evidence.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { EvidenceCard } from './card.tsx';
import { Coverage } from './coverage.tsx';
import { Dropzone, UploadCard, type Sending } from './dropzone.tsx';

// Only needed once somebody presses something.
const AddDialog = dynamic(async () => (await import('./add-dialog.tsx')).AddDialog);
const DetailsDialog = dynamic(async () => (await import('./details-dialog.tsx')).DetailsDialog);

const CHECK_AGAIN_MS = 2_000;

const FILTERS: readonly [ArtifactStatus, string][] = [
  ['verified', 'Verified'],
  ['under_review', 'Under Review'],
  ['peer_reviewed', 'Peer Reviewed'],
  ['revision_needed', 'Revision Needed'],
  ['draft', 'Draft'],
];

const isBeingChecked = ({ current, next }: Evidence) =>
  current.state === 'checking' || next?.state === 'checking';

/** The board, read again when something changes and while a file is being checked. */
function useBoard() {
  const [round, setRound] = useState(0);
  const { data, error } = useLoaded(getBoard, String(round));
  const [last, setLast] = useState<Board>();
  if (data && data !== last) setLast(data);
  const reload = useCallback(() => {
    setRound((before) => before + 1);
  }, []);
  const isChecking = data?.artifacts.some(isBeingChecked) ?? false;
  useEffect(() => {
    if (!isChecking && !(error && last)) return;
    const timer = setTimeout(reload, CHECK_AGAIN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isChecking, error, last, reload, round]);
  // The board stays on screen while a newer one is on its way.
  return { board: data ?? last, error: last ? undefined : error, reload };
}

export function EvidenceBoard() {
  const { board, error, reload } = useBoard();
  const { data: pathway } = useLoaded(getPathway, '');
  const toast = useToast();
  const [filter, setFilter] = useState<ArtifactStatus>();
  const [chosen, setChosen] = useState<File[]>([]);
  const [sending, setSending] = useState<ReadonlyMap<string, Sending>>(new Map());
  const [openId, setOpenId] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);

  const isSending = sending.size > 0;
  useEffect(() => {
    if (!isSending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => {
      removeEventListener('beforeunload', warn);
    };
  }, [isSending]);

  if (!board) return <Waking error={error} />;

  const courses = pathway?.courses.filter(({ enrolled }) => enrolled) ?? [];
  const canAdd = board.uploadsOpen && courses.length > 0;

  const choose = (files: Iterable<File>) => {
    const good: File[] = [];
    for (const file of files) {
      const problem = problemWith(file);
      if (problem) toast({ kind: 'problem', title: 'Not added', detail: problem });
      else good.push(file);
    }
    setChosen((before) => [...before, ...good]);
  };

  const send = async (slot: { id: string; url: string }, file: File) => {
    const show = (sent: number) => {
      setSending((all) => new Map(all).set(slot.id, { name: file.name, sent, size: file.size }));
    };
    show(0);
    try {
      await sendFile(slot, file, show);
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      toast({ kind: 'problem', title: `${file.name} was not sent`, detail: problem.message });
    } finally {
      setSending((all) => {
        const rest = new Map(all);
        rest.delete(slot.id);
        return rest;
      });
      reload();
    }
  };

  const shown = board.artifacts.filter(
    ({ id, status, current }) =>
      (filter === undefined || status === filter) &&
      !(sending.has(id) && current.state === 'uploading'),
  );
  const open = board.artifacts.find(({ id }) => id === openId);
  const chip = (label: string, count: number, value: ArtifactStatus | undefined) => (
    <button
      key={label}
      type="button"
      className="filter-chip"
      aria-pressed={filter === value}
      onClick={() => {
        setFilter(value);
      }}
    >
      {label} <span className="font-mono text-sm">{count}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-6 px-4 py-8 md:px-8">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-[1_1_320px]">
          <h1 className="s-display">Evidence Board</h1>
          <p className="s-muted">{courses.map(({ title }) => title).join(', ')}</p>
        </div>
        {canAdd && (
          <>
            <Button
              variant="primary"
              icon={<Upload size={20} strokeWidth={1.75} aria-hidden />}
              onClick={() => picker.current?.click()}
            >
              Add evidence
            </Button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              aria-label="Files to add"
              onChange={({ target }) => {
                choose(target.files ?? []);
                // So that choosing the same file again counts as a change.
                target.value = '';
              }}
            />
          </>
        )}
      </header>

      {board.uploadsOpen && board.testDataOnly && (
        <p className="flex items-start gap-3 rounded-2xl bg-(--disc) p-4">
          <Info size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            <strong>Test data only.</strong> Files are not scanned here yet, so please add nothing
            real, and nothing about real people.
          </span>
        </p>
      )}
      {!board.uploadsOpen && (
        <p className="rounded-2xl bg-(--disc) p-4">Files cannot be added right now.</p>
      )}
      {pathway && courses.length === 0 && (
        <div className="s-card s-card--flat flex flex-col items-start gap-3 p-6">
          <h2 className="s-h3">Your evidence belongs to a course</h2>
          <p>You can add files here once you have joined your first one.</p>
          <MainLink href="/studio/journey">See the courses</MainLink>
        </div>
      )}

      {board.artifacts.length > 0 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Show">
          {chip('All', board.artifacts.length, undefined)}
          {FILTERS.map(([status, label]) =>
            chip(label, board.artifacts.filter((one) => one.status === status).length, status),
          )}
        </div>
      )}

      <div className="evidence-grid">
        {shown.map((evidence) => (
          <EvidenceCard
            key={evidence.id}
            evidence={evidence}
            isSending={sending.has(evidence.id)}
            onOpen={() => {
              setOpenId(evidence.id);
            }}
          />
        ))}
        {canAdd && (
          <div className="flex flex-col gap-5">
            <Dropzone isFirst={board.artifacts.length === 0} onFiles={choose} />
            {[...sending].map(([id, one]) => (
              <UploadCard key={id} {...one} />
            ))}
          </div>
        )}
      </div>
      {filter && shown.length === 0 && <p>None of your evidence has this status.</p>}

      {courses.length > 0 && <Coverage courses={courses} evidence={board.artifacts} />}

      {chosen[0] && (
        <AddDialog
          key={`${chosen.length} ${chosen[0].name}`}
          file={chosen[0]}
          left={chosen.length - 1}
          courses={courses}
          onStarted={(slot, file) => {
            setChosen((files) => files.slice(1));
            void send(slot, file);
          }}
          onClose={() => {
            setChosen((files) => files.slice(1));
          }}
        />
      )}
      {open && (
        <DetailsDialog
          key={open.id}
          evidence={open}
          canReplace={board.uploadsOpen && !sending.has(open.id)}
          onReplace={async (file) => {
            void send(await startReplacement(open.id, file), file);
          }}
          onChanged={reload}
          onClose={() => {
            setOpenId(undefined);
          }}
        />
      )}
    </div>
  );
}
