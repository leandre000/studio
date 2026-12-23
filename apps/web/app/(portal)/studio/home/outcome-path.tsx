import type { OutcomeState } from '@studio/shared';
import { Check, Clock, Pencil, Plus, RotateCcw, Users, type LucideIcon } from 'lucide-react';
import type { HomeOutcome } from '../../../../lib/home.ts';
import { LaterLink } from '../../../../components/later-link.tsx';

const STATES: Record<OutcomeState, { icon: LucideIcon; label: string }> = {
  empty: { icon: Plus, label: 'Not started' },
  draft: { icon: Pencil, label: 'Draft' },
  under_review: { icon: Clock, label: 'Under Review' },
  peer_reviewed: { icon: Users, label: 'Peer Reviewed' },
  revision_needed: { icon: RotateCcw, label: 'Revision Needed' },
  verified: { icon: Check, label: 'Verified' },
};

const PER_ROW = 3;
const ROW = 196;
/** Where the coins of a row sit, in thousandths of the width. Every second row runs back. */
const COLUMNS = [170, 500, 830] as const;
const FIRST = 54;

const placeOf = (index: number) => {
  const row = Math.floor(index / PER_ROW);
  const column = row % 2 === 0 ? index % PER_ROW : PER_ROW - 1 - (index % PER_ROW);
  return { row, x: COLUMNS[column] ?? COLUMNS[0], y: row * ROW };
};

/** A road that turns at the end of each row and stops at the last coin. */
function roadFor(count: number): string {
  const last = placeOf(count - 1);
  let road = `M${COLUMNS[0]} ${FIRST}`;
  for (let row = 0; row <= last.row; row += 1) {
    const y = FIRST + row * ROW;
    const [end, bend] = row % 2 === 0 ? [830, 990] : [170, 10];
    road +=
      row === last.row ? `H${last.x}` : `H${end}C${bend} ${y} ${bend} ${y + ROW} ${end} ${y + ROW}`;
  }
  return road;
}

/** Every outcome of the course as a coin along the road, coloured by how far it is. */
export function OutcomePath({ outcomes }: { outcomes: HomeOutcome[] }) {
  if (outcomes.length === 0) return null;
  const height = (placeOf(outcomes.length - 1).row + 1) * ROW;
  const road = roadFor(outcomes.length);
  return (
    <section aria-label="Your outcomes" className="relative" style={{ height }}>
      <svg
        aria-hidden
        viewBox={`0 0 1000 ${height}`}
        preserveAspectRatio="none"
        className="path-road"
      >
        <path d={road} strokeWidth="34" />
        <path d={road} strokeWidth="4" strokeDasharray="2 16" className="path-line" />
      </svg>
      <ol>
        {outcomes.map(({ id, code, title, state }, index) => {
          const { icon: Icon, label } = STATES[state];
          const { x, y } = placeOf(index);
          return (
            <li key={id} className="path-place" style={{ left: `${x / 10}%`, top: y + 14 }}>
              <LaterLink href="/studio/evidence" className="path-link" data-state={state}>
                <span className="coin">
                  <Icon size={37} strokeWidth={3} aria-hidden />
                </span>
                <span className="sr-only">Outcome {code}</span>
                <span className="path-title">{title}</span>
                <span className="path-state">{label}</span>
              </LaterLink>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
