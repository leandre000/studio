import { GlassCard } from '@studio/ui';
import { countOf, dayInKigali } from '../../../../lib/courses.ts';
import type { CurrentCourse, Dashboard, HomeOutcome } from '../../../../lib/home.ts';
import { LaterLink } from '../../../../components/later-link.tsx';

const WIDTH = 324;
const MARGIN = 24;
/** Heights the stars follow, so that a row of them looks like a constellation. */
const HEIGHTS = [92, 54, 72, 30, 48, 96, 118, 84, 40, 62, 112, 74] as const;
const STAR = 'M0-13 3.4-4.7 12.4-4 5.6 1.8 7.6 10.5 0 5.9-7.6 10.5-5.6 1.8-12.4-4-3.4-4.7Z';

/** One star for each outcome. The lit ones come first, whichever outcomes they stand for. */
export function StarMap({ lit, total }: { lit: number; total: number }) {
  const step = (WIDTH - 2 * MARGIN) / Math.max(1, total - 1);
  const stars = Array.from({ length: total }, (_, index) => ({
    x: MARGIN + index * step,
    y: HEIGHTS[index % HEIGHTS.length] ?? 0,
    isLit: index < lit,
  }));
  return (
    <svg aria-hidden viewBox={`0 0 ${WIDTH} 150`} className="h-auto w-full">
      {stars.slice(1).map(({ x, y, isLit }, index) => {
        const from = stars[index];
        return (
          from && (
            <path key={x} d={`M${from.x} ${from.y}L${x} ${y}`} data-lit={isLit || undefined} />
          )
        );
      })}
      {stars.map(({ x, y, isLit }) => (
        <path
          key={x}
          d={STAR}
          transform={`translate(${x} ${y})`}
          className="star"
          data-lit={isLit || undefined}
        />
      ))}
    </svg>
  );
}

/** Each verified outcome lights a star (FR-ENG-002). */
export function Stars({ outcomes, title }: { outcomes: HomeOutcome[]; title: string }) {
  if (outcomes.length === 0) return null;
  const lit = outcomes.filter(({ state }) => state === 'verified').length;
  const left = outcomes.length - lit;
  return (
    <section className="stars">
      <h2 className="s-h3">
        {left === 0 ? `${title} is complete` : `${countOf(lit, 'star')} lit`}
      </h2>
      <StarMap lit={lit} total={outcomes.length} />
      <p className="s-small">
        {left === 0
          ? 'Every star of this course is yours.'
          : `Each verified outcome lights one. ${left} to go.`}
      </p>
    </section>
  );
}

export function Deadlines({ deadlines }: { deadlines: CurrentCourse['deadlines'] }) {
  if (deadlines.length === 0) return null;
  return (
    <GlassCard className="p-5">
      <h2 className="s-h3">Coming up</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {deadlines.map(({ title, dueAt }) => (
          <li key={title} className="flex items-baseline justify-between gap-4">
            <span className="font-bold">{title}</span>
            <span className="s-small s-muted shrink-0">{dayInKigali(dueAt)}</span>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

export function LiveLink() {
  return (
    <GlassCard className="px-5 py-3">
      <h2>
        <LaterLink href="/studio/live" className="s-h3 flex min-h-12 items-center">
          Live sessions
        </LaterLink>
      </h2>
      <p className="s-small s-muted">When your class meets here, and what you missed.</p>
    </GlassCard>
  );
}

export function ReadyForPortfolio({ artifacts }: { artifacts: Dashboard['readyForPortfolio'] }) {
  if (artifacts.length === 0) return null;
  return (
    <GlassCard className="p-5">
      <h2 className="s-h3">Ready for your portfolio</h2>
      <ul className="mt-2 flex flex-col">
        {artifacts.map(({ id, title }) => (
          <li key={id}>
            <LaterLink href="/studio/portfolio" className="flex min-h-12 items-center font-bold">
              {title}
            </LaterLink>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}
