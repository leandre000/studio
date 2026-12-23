'use client';

import { Badge } from '@studio/ui';
import { PencilLine } from 'lucide-react';
import { Avatar } from '../../../../components/avatar.tsx';
import { EmptySection } from '../../../../components/empty-section.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { getStudents, type StudentWorkbooks } from '../../../../lib/comments.ts';
import { countOf } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { findSection } from '../../../../lib/portals.ts';
import { momentInKigali } from '../../../../lib/review.ts';

type Workbook = StudentWorkbooks['workbooks'][number];

const WorkbookLink = ({ workbook }: { workbook: Workbook }) => (
  <LaterLink href={`/ops/cohorts/${workbook.id}`} className="thread-link text-text no-underline">
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="font-bold break-words">{workbook.title}</span>
      <span className="s-small s-muted">
        {countOf(workbook.wordCount, 'word')}
        {workbook.wordTarget !== null && ` of ${workbook.wordTarget.toLocaleString('en-GB')}`}, last
        changed {momentInKigali(workbook.updatedAt)}
      </span>
    </span>
    {workbook.toCheck > 0 && (
      <Badge icon={<PencilLine size={16} strokeWidth={1.75} aria-hidden />}>
        {countOf(workbook.toCheck, 'comment')} to check
      </Badge>
    )}
  </LaterLink>
);

/** Whom somebody looks after, and what they are writing (FR-WBK-009). */
export function Students() {
  const { data, error } = useLoaded(getStudents, '');
  if (!data) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const section = findSection('/ops/cohorts');
  if (data.students.length === 0) return section && <EmptySection section={section} />;
  return (
    <div className="flex max-w-[960px] flex-col gap-6 px-4 py-6 md:px-8">
      <h1 className="s-h1">Students</h1>
      <ul className="flex flex-col gap-4">
        {data.students.map(({ enrollmentId, fullName, courseCode, courseTitle, workbooks }) => (
          <li key={enrollmentId} className="s-card s-card--flat flex flex-col gap-3 p-5">
            <div className="flex items-center gap-3">
              <Avatar name={fullName} />
              <div className="min-w-0">
                <h2 className="s-h3 break-words">{fullName}</h2>
                <p className="s-small s-muted">
                  {courseCode} {courseTitle}
                </p>
              </div>
            </div>
            {workbooks.length === 0 ? (
              <p className="s-muted">Has not started to write.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {workbooks.map((workbook) => (
                  <li key={workbook.id}>
                    <WorkbookLink workbook={workbook} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
