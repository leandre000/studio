import { Check } from 'lucide-react';
import { Picture } from '../../../../components/picture.tsx';
import { countOf, pictureOf, slugOf } from '../../../../lib/courses.ts';
import type { HomeCourse } from '../../../../lib/home.ts';
import { LaterLink } from '../../../../components/later-link.tsx';

const LABELS: Record<HomeCourse['state'], string> = {
  complete: 'Complete',
  current: 'You are here',
  joined: 'Open',
  later: 'Opens later',
};

/** The six courses (FR-STU-001), and how much of all of them is verified (FR-STU-003). */
export function CourseRow({ courses }: { courses: HomeCourse[] }) {
  const total = courses.reduce((sum, { outcomeCount }) => sum + outcomeCount, 0);
  const verified = courses.reduce((sum, { verifiedCount }) => sum + verifiedCount, 0);
  const percent = total === 0 ? 0 : Math.floor((verified / total) * 100);
  return (
    <section className="flex flex-col gap-3 px-5 md:px-0">
      <div>
        <h2 className="s-h2">Your six courses</h2>
        <p className="s-muted">
          {percent}% verified, {verified} of {countOf(total, 'outcome')}
        </p>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2">
        {courses.map(({ code, title, state }) => (
          <li key={code}>
            <LaterLink
              href={`/studio/courses/${slugOf(code)}`}
              className="course-spot"
              data-state={state}
            >
              <span className="course-spot__disc">
                <Picture name={pictureOf(code)} size={66} />
                {state === 'complete' && (
                  <span className="course-spot__done">
                    <Check size={18} strokeWidth={3} aria-hidden />
                  </span>
                )}
              </span>
              <span className="font-bold">{title}</span>
              <span className="s-small s-muted">{LABELS[state]}</span>
            </LaterLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
