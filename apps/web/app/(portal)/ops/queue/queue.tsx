'use client';

import type { ReviewAction } from '@studio/shared';
import { Button, Switch, useToast } from '@studio/ui';
import { ArrowLeft, SlidersHorizontal, Square, SquareCheck } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Waking } from '../../../../components/waking.tsx';
import { useLoaded } from '../../../../lib/hooks.ts';
import { timeLeft, type QueueItem } from '../../../../lib/review.ts';
import { NO_FILTERS, type Filters } from './filters.ts';
import { Decide } from './decide.tsx';
import { useQueueSource } from './source.ts';
import { Work } from './work.tsx';

const FilterDialog = dynamic(async () => (await import('./filter-dialog.tsx')).FilterDialog);

const BatchDialog = dynamic(async () => (await import('./batch-dialog.tsx')).BatchDialog);

/** The API takes this many at once. */
const MOST = 50;
const EVERY_MINUTE = 60_000;
const SHORTCUTS = 'studio.queue-shortcuts';

const DONE: Record<ReviewAction, string> = {
  verify: 'Verified',
  request_revision: 'Sent back with your note',
  feedback: 'Feedback sent',
};

function Row({
  item,
  isOpen,
  isPicked,
  onPress,
}: {
  item: QueueItem;
  isOpen: boolean;
  /** While several are being chosen. */
  isPicked: boolean | undefined;
  onPress: () => void;
}) {
  const Box = isPicked ? SquareCheck : Square;
  const { student, outcomes, title, standing, minutesLeft, answeredAt, assignee } = item;
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isOpen) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);
  return (
    <li>
      <button
        ref={row}
        type="button"
        className="queue-row"
        aria-current={isOpen || undefined}
        aria-pressed={isPicked}
        onClick={onPress}
      >
        {isPicked !== undefined && (
          <Box size={24} strokeWidth={1.75} className="shrink-0" aria-hidden />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-bold break-words">{student.fullName}</span>
          <span className="s-small s-muted break-words">
            {outcomes[0]?.code} {title}
          </span>
          {assignee && <span className="s-small s-muted">For {assignee.fullName}</span>}
        </span>
        <span
          className="s-small shrink-0 font-mono"
          data-standing={answeredAt ? undefined : standing}
        >
          {answeredAt ? (
            'Answered'
          ) : (
            <>
              {timeLeft(minutesLeft)}
              {minutesLeft >= 0 && <span className="sr-only"> left to answer</span>}
            </>
          )}
        </span>
      </button>
    </li>
  );
}

/** Whether single letters work as shortcuts. Speech input can press them by accident. */
function useShortcuts() {
  const [isOn, setIsOn] = useState(() => localStorage.getItem(SHORTCUTS) !== 'off');
  const change = (on: boolean) => {
    localStorage.setItem(SHORTCUTS, on ? 'on' : 'off');
    setIsOn(on);
  };
  return [isOn, change] as const;
}

const isTyping = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement && target.closest('input, textarea, [role="dialog"]') !== null;

export function ReviewQueue() {
  const toast = useToast();
  const { getQueue, practice } = useQueueSource();
  const [openId, setOpenId] = useState(useSearchParams().get('item'));
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [isFiltering, setIsFiltering] = useState(false);
  const [round, setRound] = useState(0);
  /** As they looked when they were chosen, so that a newer file is noticed. */
  const [picked, setPicked] = useState<ReadonlyMap<string, QueueItem>>();
  const [deciding, setDeciding] = useState<readonly QueueItem[]>();
  const [hasShortcuts, setHasShortcuts] = useShortcuts();
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
  const { data: queue, error } = useLoaded(getQueue, query.toString(), round);

  useEffect(() => {
    const timer = setInterval(() => {
      setRound((before) => before + 1);
    }, EVERY_MINUTE);
    return () => {
      clearInterval(timer);
    };
  }, []);

  const groups = [
    ...Map.groupBy(queue?.items ?? [], ({ module }: QueueItem) => module.id).values(),
  ];
  const inOrder = groups.flat();
  const show = (changed: Filters) => {
    setFilters(changed);
    // Nobody should decide about something that the list no longer shows.
    setPicked(picked && new Map());
  };
  const pick = (item: QueueItem) => {
    const changed = new Map(picked);
    if (!changed.delete(item.id) && changed.size < MOST) changed.set(item.id, item);
    setPicked(changed);
  };
  const step = (by: 1 | -1) => {
    const at = inOrder.findIndex(({ id }) => id === openId);
    const next = inOrder[at < 0 ? 0 : at + by];
    if (next) setOpenId(next.id);
  };

  useEffect(() => {
    if (!hasShortcuts) return;
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event)) return;
      const key = event.key.toLowerCase();
      if (key === 'j') step(1);
      else if (key === 'k') step(-1);
      else return;
      event.preventDefault();
    };
    addEventListener('keydown', press);
    return () => {
      removeEventListener('keydown', press);
    };
  });

  const count = (whose: Filters['whose'], label: string, amount: number | undefined) => (
    <button
      type="button"
      className="filter-chip"
      aria-pressed={filters.whose === whose}
      onClick={() => {
        show({ ...filters, whose });
      }}
    >
      {label} <span className="font-mono text-sm">{amount}</span>
    </button>
  );
  const filtersOn = Object.entries(filters).filter(
    ([name, value]) => name !== 'whose' && value !== NO_FILTERS[name as keyof Filters],
  ).length;

  return (
    <>
      <header className="border-line flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-5 py-3 md:px-7">
        <h1 className="flex-1 text-2xl leading-8 font-extrabold">
          {practice ? 'Practice queue' : 'Evidence queue'}
        </h1>
        <div className="hidden items-center gap-4 lg:flex">
          {hasShortcuts && (
            <span className="s-small s-muted">
              <kbd>J</kbd> <kbd>K</kbd> next, previous
            </span>
          )}
          <Switch label="Shortcuts" checked={hasShortcuts} onCheckedChange={setHasShortcuts} />
        </div>
      </header>
      <div className="queue" data-open={openId !== null || undefined}>
        <section aria-label="Waiting" className="queue__list">
          <div className="border-line flex items-center gap-1 border-b p-3">
            {count('mine', 'Mine', queue?.open.mine)}
            {count('all', 'All', queue?.open.all)}
            {!practice && (
              <span className="ml-auto">
                <Button
                  variant="ghost"
                  icon={<SlidersHorizontal size={20} strokeWidth={1.75} aria-hidden />}
                  onClick={() => {
                    setIsFiltering(true);
                  }}
                >
                  Filter{filtersOn > 0 && ` (${filtersOn})`}
                </Button>
              </span>
            )}
          </div>
          {!queue && <Waking error={error} />}
          {queue?.items.length === 0 && (
            <div className="flex flex-col gap-1 p-5">
              <h2 className="s-h3">Nothing to review</h2>
              <p className="s-muted">
                {filtersOn > 0 || filters.whose === 'mine'
                  ? 'Nothing here matches. Look at All, or change the filter.'
                  : 'Work that students send waits here, oldest first.'}
              </p>
            </div>
          )}
          {inOrder.length > 1 && filters.state !== 'decided' && (
            <div className="queue__several">
              {picked ? (
                <>
                  <Button
                    variant="primary"
                    disabledReason={picked.size === 0 ? 'Choose from the list first' : undefined}
                    onClick={() => {
                      setDeciding([...picked.values()]);
                    }}
                  >
                    Decide about {picked.size}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setPicked(undefined);
                    }}
                  >
                    Cancel
                  </Button>
                  {picked.size === MOST && (
                    <p className="s-small s-muted">That is the most at once.</p>
                  )}
                </>
              ) : (
                <Button
                  variant="ghost"
                  icon={<SquareCheck size={20} strokeWidth={1.75} aria-hidden />}
                  onClick={() => {
                    setPicked(new Map());
                  }}
                >
                  Choose several
                </Button>
              )}
            </div>
          )}
          {groups.map((items) => (
            <section key={items[0]?.module.id} aria-label={items[0]?.module.title}>
              <h2 className="s-small s-muted flex justify-between gap-3 px-4 pt-5 pb-2">
                <span>
                  {items[0]?.courseTitle}, module {items[0]?.module.position}
                </span>
                <span aria-hidden className="shrink-0">
                  Time left
                </span>
              </h2>
              <ul className="divide-line border-line divide-y border-y">
                {items.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    isOpen={item.id === openId}
                    isPicked={picked?.has(item.id)}
                    onPress={() => {
                      if (picked) pick(item);
                      else setOpenId(item.id);
                    }}
                  />
                ))}
              </ul>
            </section>
          ))}
          {queue && queue.found > queue.items.length && (
            <p className="s-small s-muted p-4">
              These are the first {queue.items.length} of {queue.found}. Filter to find others.
            </p>
          )}
        </section>
        {openId === null ? (
          <p className="s-muted hidden p-10 lg:block">Choose something from the list.</p>
        ) : (
          <OpenReview
            key={openId}
            id={openId}
            round={round}
            // A letter could then mean the open one or the chosen ones.
            hasShortcuts={hasShortcuts && !picked}
            onBack={() => {
              setOpenId(null);
            }}
            onDecided={(action, item) => {
              const detail = practice?.hintFor(item, action);
              toast({ kind: 'success', title: DONE[action], ...(detail && { detail }) });
              setRound((before) => before + 1);
              if (action === 'feedback') return;
              const at = inOrder.findIndex(({ id }) => id === openId);
              setOpenId((inOrder[at + 1] ?? inOrder[at - 1])?.id ?? null);
            }}
            onChanged={() => {
              setRound((before) => before + 1);
            }}
          />
        )}
      </div>
      {deciding && (
        <BatchDialog
          items={deciding}
          onDecided={(action, refused) => {
            const done = deciding.length - refused;
            if (done > 0) toast({ kind: 'success', title: `${DONE[action]}: ${done}` });
            setRound((before) => before + 1);
            setPicked(undefined);
            if (refused === 0) setDeciding(undefined);
          }}
          onClose={() => {
            setDeciding(undefined);
          }}
        />
      )}
      {isFiltering && (
        <FilterDialog
          filters={filters}
          onClose={() => {
            setIsFiltering(false);
          }}
          onChange={(changed) => {
            show(changed);
            setIsFiltering(false);
          }}
        />
      )}
    </>
  );
}

function OpenReview({
  id,
  round,
  onBack,
  ...rest
}: {
  id: string;
  round: number;
  hasShortcuts: boolean;
  onBack: () => void;
  onDecided: (action: ReviewAction, item: QueueItem) => void;
  onChanged: () => void;
}) {
  const { getReview } = useQueueSource();
  const { data: review, error } = useLoaded(getReview, id, round);
  return (
    <>
      <div className="px-4 pt-3 lg:hidden">
        <Button
          variant="ghost"
          icon={<ArrowLeft size={20} strokeWidth={1.75} aria-hidden />}
          onClick={onBack}
        >
          Back to the list
        </Button>
      </div>
      {review ? (
        <>
          <Work review={review} />
          <Decide review={review} {...rest} />
        </>
      ) : (
        <div className="p-6">
          <Waking error={error} />
        </div>
      )}
    </>
  );
}
