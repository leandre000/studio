'use client';

import type { LiveMode } from '@studio/shared';
import { Button, Dialog } from '@studio/ui';
import { CloudOff, PencilLine, Presentation, Radio } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { FormError } from '../../../../../components/form-parts.tsx';
import { useChange } from '../../../../../components/use-change.ts';
import { Waking } from '../../../../../components/waking.tsx';
import { countOf } from '../../../../../lib/courses.ts';
import { useAction, usePolled } from '../../../../../lib/hooks.ts';
import {
  changeSession,
  endSession,
  getConsole,
  isOver,
  MODE_NAMES,
  setMode,
  STAFF_ONLY,
  startSession,
  whenInKigali,
  type LiveConsole,
} from '../../../../../lib/live.ts';
import { ClassList } from './class-list.tsx';
import { Exercises } from './exercises.tsx';
import { ClassScreen, ScreenCodes } from './screen.tsx';

const PlanDialog = dynamic(async () => (await import('../plan-dialog.tsx')).PlanDialog);
const Slides = dynamic(async () => (await import('./slides.tsx')).Slides);

const pace = (data: LiveConsole | undefined) => (data?.session.status === 'live' ? 2_500 : 15_000);

function EndDialog({
  id,
  isForStaff,
  onClose,
  onEnded,
}: Record<'onClose' | 'onEnded', () => void> & { id: string; isForStaff: boolean }) {
  const { pending, error, run } = useAction(async () => {
    await endSession(id);
    onEnded();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="End this session?"
      description={`Every class screen goes off${isForStaff ? '.' : ' and all sharing stops. What students wrote stays in their workbooks.'}`}
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            End the session
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Go on teaching
          </Button>
        </>
      }
    >
      <FormError>{error?.message}</FormError>
    </Dialog>
  );
}

const MODES = [
  { mode: 'learning', icon: PencilLine },
  { mode: 'presentation', icon: Presentation },
] as const;

function ModeSwitch({
  mode,
  pending,
  onChange,
}: {
  mode: LiveMode;
  pending: boolean;
  onChange: (mode: LiveMode) => void;
}) {
  return (
    <div role="group" aria-label="Mode" className="flex gap-1">
      {MODES.map(({ mode: one, icon: Icon }) => (
        <Button
          key={one}
          aria-pressed={mode === one}
          loading={pending && one !== mode}
          icon={<Icon size={18} strokeWidth={1.75} aria-hidden />}
          onClick={() => {
            if (one !== mode) onChange(one);
          }}
        >
          {MODE_NAMES[one]}
        </Button>
      ))}
    </div>
  );
}

function stateOf({ session, participants, expected }: LiveConsole): string {
  const { status, startsAt, startedAt } = session;
  if (status === 'scheduled') return `Planned for ${whenInKigali(startsAt)}`;
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'ended') {
    const joined =
      expected === null
        ? `${countOf(participants.length, 'colleague')} joined`
        : `${participants.length} of ${countOf(expected, 'student')} joined`;
    return `Held on ${whenInKigali(startedAt ?? startsAt)}, ${joined}`;
  }
  const here = participants.filter((one) => one.here).length;
  return `Live, ${expected === null ? countOf(here, 'colleague') : countOf(here, 'student')} here`;
}

export function HostConsole({ id }: { id: string }) {
  const { data, error, reload } = usePolled(getConsole, id, pace);
  const [open, setOpen] = useState<'end' | 'plan'>();
  const { pending, run } = useChange(reload);
  const close = () => {
    setOpen(undefined);
  };
  if (!data || isOver(error)) return <Waking error={error} />;

  const { session, exercises } = data;
  const isLive = session.status === 'live';
  const isOpen = isLive || session.status === 'scheduled';
  const hasOpenExercise = exercises.some(({ openedAt, closedAt }) => openedAt && !closedAt);
  const parts = { data, onChanged: reload };
  return (
    <div className="flex flex-col gap-5 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex-[1_1_280px]">
          <h1 className="text-2xl leading-8 font-extrabold">{session.title}</h1>
          <p className="s-muted flex items-center gap-2">
            {isLive && <Radio size={18} strokeWidth={1.75} aria-hidden className="text-(--link)" />}
            {stateOf(data)}
          </p>
          <p className="s-small s-muted">
            {session.classOf
              ? `${session.classOf.cohortName}, ${session.classOf.courseCode}, ${session.classOf.moduleTitle}`
              : STAFF_ONLY}
          </p>
        </div>
        {isOpen && (
          <>
            <ModeSwitch
              mode={session.mode}
              pending={pending}
              onChange={(mode) => {
                run(() => setMode(id, mode));
              }}
            />
            <Button
              onClick={() => {
                setOpen('plan');
              }}
            >
              {isLive ? 'Change the files' : 'Change the plan'}
            </Button>
          </>
        )}
        {session.status === 'scheduled' && (
          <>
            <Button
              variant="ghost"
              loading={pending}
              onClick={() => {
                run(() => changeSession(id, { cancelled: true }));
              }}
            >
              Cancel the session
            </Button>
            <Button
              variant="primary"
              loading={pending}
              onClick={() => {
                run(() => startSession(id));
              }}
            >
              Start session
            </Button>
          </>
        )}
        {isLive && (
          <Button
            variant={hasOpenExercise || exercises.length === 0 ? 'primary' : 'secondary'}
            onClick={() => {
              setOpen('end');
            }}
          >
            End session
          </Button>
        )}
      </header>
      {error && (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-(--disc) p-4">
          <CloudOff size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />
          The connection is weak. This is how it was a moment ago.
        </p>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5">
          <Exercises {...parts} />
          {isLive && <Slides {...parts} />}
        </div>
        <ClassList data={data} />
        {isOpen && (
          <div className="flex min-w-0 flex-col gap-5">
            {isLive && <ClassScreen {...parts} />}
            <ScreenCodes {...parts} />
          </div>
        )}
      </div>
      {open === 'end' && (
        <EndDialog
          id={id}
          isForStaff={session.classOf === null}
          onClose={close}
          onEnded={() => {
            close();
            reload();
          }}
        />
      )}
      {open === 'plan' && (
        <PlanDialog
          existing={data}
          onClose={close}
          onSaved={() => {
            close();
            reload();
          }}
        />
      )}
    </div>
  );
}
