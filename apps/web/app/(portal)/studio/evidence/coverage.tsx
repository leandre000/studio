import type { CourseCode, CoverageState } from '@studio/shared';
import { Circle, CircleCheck, FileCheck2, type LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { countOf, type CourseSummary } from '../../../../lib/courses.ts';
import { getCoverage, type Evidence } from '../../../../lib/evidence.ts';
import { useLoaded } from '../../../../lib/hooks.ts';

const STATES: Record<CoverageState, { icon: LucideIcon; label: (count: number) => string }> = {
  empty: { icon: Circle, label: () => 'Nothing yet' },
  has_evidence: { icon: FileCheck2, label: (count) => countOf(count, 'file') },
  verified: { icon: CircleCheck, label: () => 'Verified' },
};

/** Which outcomes have evidence, which are verified, and which are empty (FR-EVD-006). */
export function Coverage({
  courses,
  evidence,
}: {
  courses: CourseSummary[];
  evidence: Evidence[];
}) {
  const id = useId();
  const [picked, setPicked] = useState<CourseCode>();
  const course = picked ?? courses[0]?.code ?? '';
  // Read again when the evidence changes.
  const key = `${course}|${evidence.map((one) => `${one.id}${one.status}`).join()}`;
  const { data } = useLoaded(loadCoverage, key);
  const [last, setLast] = useState<{ course: string; data: NonNullable<typeof data> }>();
  if (data && data !== last?.data) setLast({ course, data });
  const outcomes = (data ?? (last?.course === course ? last.data : undefined))?.outcomes;
  const covered = outcomes?.filter(({ state }) => state !== 'empty').length ?? 0;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={id} className="s-h2">
            What your outcomes have
          </h2>
          {outcomes && (
            <p className="s-muted">
              {covered} of {countOf(outcomes.length, 'outcome')} with evidence
            </p>
          )}
        </div>
        {courses.length > 1 && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Course">
            {courses.map(({ code, title }) => (
              <button
                key={code}
                type="button"
                className="filter-chip"
                aria-pressed={code === course}
                onClick={() => {
                  setPicked(code);
                }}
              >
                {title}
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className="coverage-grid">
        {outcomes?.map(({ id: outcomeId, code, title, state, evidenceCount, required }) => {
          const { icon: Icon, label } = STATES[state];
          return (
            <li key={outcomeId} className="coverage-tile" data-state={state}>
              <span className="s-small s-muted">
                {code}
                {!required && ', optional'}
              </span>
              <span className="flex-1 font-bold">{title}</span>
              <span className="s-small flex items-center gap-2">
                <Icon size={16} strokeWidth={2} aria-hidden />
                {label(evidenceCount)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const loadCoverage = (key: string) => getCoverage(key.split('|', 1)[0] ?? '');
