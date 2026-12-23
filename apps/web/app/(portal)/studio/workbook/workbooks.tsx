'use client';

import Link from 'next/link';
import { MainLink } from '../../../../components/form-parts.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { countOf } from '../../../../lib/courses.ts';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getWorkbooks, type WorkbookSummary } from '../../../../lib/workbook.ts';

export function Workbooks() {
  const { data, error } = useLoaded(getWorkbooks, '');
  if (!data) return <Waking error={error} />;
  const [latest] = data.workbooks;
  return (
    <div className="flex max-w-[880px] flex-col gap-6 px-5 py-8 md:px-8">
      <h1 className="s-display">Write</h1>
      {!latest && (
        <div className="s-card s-card--flat flex flex-col items-start gap-3 p-6">
          <h2 className="s-h3">Your first page is waiting</h2>
          <p>Open your course, choose a module, and press Write.</p>
          <MainLink href="/studio/journey">Find your course</MainLink>
        </div>
      )}
      <WorkbookList workbooks={data.workbooks} />
    </div>
  );
}

export function WorkbookList({ workbooks }: { workbooks: WorkbookSummary[] }) {
  return (
    <ul className="flex w-full flex-col gap-4">
      {workbooks.map(({ id, title, courseCode, wordCount, wordTarget }) => (
        <li key={id}>
          <Link
            href={`/studio/workbook/${id}`}
            className="s-card s-card--lifted text-text flex flex-col gap-1 p-5 no-underline"
          >
            <span className="s-small s-muted">{courseCode}</span>
            <span className="s-h3">{title}</span>
            <span>
              {wordTarget === null
                ? countOf(wordCount, 'word')
                : `${wordCount.toLocaleString('en-GB')} of ${countOf(wordTarget, 'word')}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
