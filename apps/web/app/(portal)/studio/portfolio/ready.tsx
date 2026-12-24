import { Button } from '@studio/ui';
import { CircleCheck } from 'lucide-react';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import '../../../../components/paper.css';
import { countOf } from '../../../../lib/courses.ts';
import type { PortfolioCourse } from '../../../../lib/publishing.ts';

const Row = ({ name, amount }: { name: string; amount: string }) => (
  <li className="border-line flex items-center gap-3 border-t py-2.5">
    <CircleCheck size={22} strokeWidth={1.75} aria-hidden className="text-ok shrink-0" />
    <span className="min-w-0 flex-1 break-words">{name}</span>
    <span className="s-small s-muted shrink-0">{amount}</span>
  </li>
);

/** Every outcome of a course is verified, so the work can become a paper (FR-PUB-001). */
export function Ready({ course, onPromote }: { course: PortfolioCourse; onPromote: () => void }) {
  const { fullName } = usePortalSession().session.user;
  const parts = Map.groupBy(course.sections, ({ module }) => module);
  const hasText = course.sections.length > 0;
  return (
    <section
      aria-labelledby={`ready-${course.enrollmentId}`}
      className="golden flex flex-wrap items-center gap-x-14 gap-y-10 p-6 md:p-12"
    >
      <div className="flex min-w-0 flex-[1_1_min(380px,100%)] flex-col gap-6">
        <div className="flex flex-col gap-3">
          <h2 id={`ready-${course.enrollmentId}`} className="s-h1">
            Your research is ready to become a paper
          </h2>
          <p className="s-muted s-body-lg">
            Every outcome of {course.title} is verified. We bring your work together in one
            document, for you to read before anyone else does.
          </p>
        </div>
        <ul>
          {[...parts].map(([module, sections]) => (
            <Row
              key={module}
              name={module}
              amount={countOf(
                sections.reduce((sum, { words }) => sum + words, 0),
                'word',
              )}
            />
          ))}
          <Row name="Evidence" amount={countOf(course.evidence.length, 'item')} />
        </ul>
        <div className="flex flex-col items-start gap-4">
          <Button
            variant="primary"
            className="gold"
            data-calls
            disabledReason={hasText ? undefined : 'Write something in your workbook first'}
            onClick={onPromote}
          >
            Promote to Complete Research Paper
          </Button>
          <p className="s-small s-muted">
            Next: you preview it, staff approve it, then you decide who can see it.
          </p>
        </div>
      </div>
      <div
        aria-hidden
        data-theme="light"
        className="sheet-small hidden min-h-[380px] flex-[0_1_340px] flex-col gap-4 lg:flex"
      >
        <span className="s-small s-muted">RCIL research paper</span>
        <span className="paper-link">{course.title}</span>
        <span>{fullName}</span>
        <span className="bg-sky relative mt-auto h-[130px] overflow-hidden rounded">
          <svg className="absolute inset-x-0 bottom-0 h-[130px] w-full">
            <use href="/scene.svg#river" />
          </svg>
        </span>
      </div>
    </section>
  );
}
