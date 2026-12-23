import { PROGRESS_NAMES, type ProgressCounts } from '../lib/live.ts';

const ORDER = ['done', 'writing', 'not_started'] as const;

/** How far the class is, as one bar and in words. */
export function ProgressBar({ counts }: { counts: ProgressCounts }) {
  const total = ORDER.reduce((sum, one) => sum + counts[one], 0);
  return (
    <div className="flex flex-col gap-2">
      {total > 0 && (
        <svg
          aria-hidden
          className="class-bar"
          viewBox={`0 0 ${total} 1`}
          preserveAspectRatio="none"
        >
          {ORDER.map((one, index) => (
            <rect
              key={one}
              data-progress={one}
              x={ORDER.slice(0, index).reduce((sum, before) => sum + counts[before], 0)}
              width={counts[one]}
              height={1}
            />
          ))}
        </svg>
      )}
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {ORDER.map((one) => (
          <li key={one} className="class-key" data-progress={one}>
            <strong>{counts[one]}</strong> {PROGRESS_NAMES[one].toLowerCase()}
          </li>
        ))}
      </ul>
    </div>
  );
}
