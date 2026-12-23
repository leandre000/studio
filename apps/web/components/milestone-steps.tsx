import { countOf } from '../lib/courses.ts';
import { MILESTONE_NAMES } from '../lib/home.ts';
import type { MilestoneProgress } from '../lib/insight.ts';

/** The six milestones of one course as small steps (FR-MIL-003). */
export function MilestoneSteps({ milestones }: { milestones: MilestoneProgress[] }) {
  return (
    <ol className="flex gap-1">
      {milestones.map(({ name, required, verified }) => {
        const state = required === 0 ? 'none' : verified === required ? 'done' : 'open';
        const said =
          state === 'none'
            ? 'not part of this course'
            : `${verified} of ${countOf(required, 'outcome')} verified`;
        return (
          <li
            key={name}
            className="milestone-step"
            data-state={state}
            title={`${MILESTONE_NAMES[name]}: ${said}`}
          >
            {state === 'open' && verified > 0 && (
              <span
                className="milestone-step__part"
                style={{ width: `${(verified / required) * 100}%` }}
              />
            )}
            <span className="sr-only">
              {MILESTONE_NAMES[name]}: {said}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
