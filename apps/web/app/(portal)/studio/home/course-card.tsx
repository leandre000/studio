import { Picture } from '../../../../components/picture.tsx';
import { countOf, pictureOf, slugOf } from '../../../../lib/courses.ts';
import { MILESTONE_NAMES, type CurrentCourse, type HomeCourse } from '../../../../lib/home.ts';
import { LaterLink } from '../../../../components/later-link.tsx';

/** The course being worked on, and its six milestones (FR-STU-002). */
export function CourseCard({ course, current }: { course: HomeCourse; current: CurrentCourse }) {
  const { milestones, milestone } = current;
  const number = milestones.findIndex(({ name }) => name === milestone) + 1;
  const place = milestone
    ? `You are on ${MILESTONE_NAMES[milestone]}, milestone ${number} of ${milestones.length}`
    : `All ${milestones.length} milestones done`;
  return (
    <section className="course-card">
      <span className="course-card__picture">
        <Picture name={pictureOf(course.code)} />
      </span>
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-2">
        <p className="font-semibold">Course {course.position} of 6</p>
        <h2 className="text-[30px] leading-[34px] font-extrabold">
          <LaterLink
            href={`/studio/courses/${slugOf(course.code)}`}
            className="flex min-h-12 items-center text-inherit no-underline"
          >
            {course.title}
          </LaterLink>
        </h2>
        <ol className="flex gap-1.5">
          {milestones.map(({ name, verified, required }) => (
            <li
              key={name}
              className="course-card__step"
              data-done={verified >= required || undefined}
            >
              <span className="sr-only">
                {MILESTONE_NAMES[name]}: {verified} of {countOf(required, 'outcome')} verified
              </span>
              <span
                aria-hidden
                style={{ width: `${required === 0 ? 100 : (verified / required) * 100}%` }}
              />
            </li>
          ))}
        </ol>
        <p>{place}</p>
      </div>
    </section>
  );
}
