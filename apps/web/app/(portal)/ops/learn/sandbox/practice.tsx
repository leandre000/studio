'use client';

import { Button } from '@studio/ui';
import { FlaskConical, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { LaterLink } from '../../../../../components/later-link.tsx';
import { ReviewQueue } from '../../queue/queue.tsx';
import { QueueSource } from '../../queue/source.ts';
import { practiceSource } from './made-up.ts';

/** The review queue with work that nobody sent (FR-SLS-006). It never asks the API for any. */
export function Practice() {
  const [round, setRound] = useState(() => ({ number: 0, source: practiceSource() }));
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-(--disc) px-5 py-2 md:px-7">
        <FlaskConical size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <p className="flex-[1_1_240px]">
          <strong>Practice cohort.</strong> Nothing here is real, and nothing is saved.
        </p>
        <Button
          variant="ghost"
          icon={<RotateCcw size={18} strokeWidth={1.75} aria-hidden />}
          onClick={() => {
            setRound({ number: round.number + 1, source: practiceSource() });
          }}
        >
          Start again
        </Button>
        <LaterLink href="/ops/learn" className="s-btn s-btn--ghost">
          Leave
        </LaterLink>
      </div>
      <QueueSource value={round.source}>
        <ReviewQueue key={round.number} />
      </QueueSource>
    </>
  );
}
