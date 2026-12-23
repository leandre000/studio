'use client';

import { Button, Textarea, useToast } from '@studio/ui';
import { ArrowLeft, UserPlus } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { AssignDialog } from '../../../../../components/assign-dialog.tsx';
import { FormError, GhostLink } from '../../../../../components/form-parts.tsx';
import { useNews, useReadAbout } from '../../../../../components/news.tsx';
import { CommentsBeside, TextComments } from '../../../../../components/text-comments.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { addComment, getComments, type QuotedWords } from '../../../../../lib/comments.ts';
import { countOf } from '../../../../../lib/courses.ts';
import { useAction, useLoaded } from '../../../../../lib/hooks.ts';
import {
  assignSection,
  readWorkbook,
  type Section,
  type Workbook,
} from '../../../../../lib/workbook.ts';

const CommentedText = dynamic(
  async () => (await import('../../../studio/workbook/[id]/editor.tsx')).CommentedText,
  { ssr: false },
);

const WHOLE_SECTION: QuotedWords = { quote: '', quoteBefore: '' };

function NewComment({
  workbookId,
  sectionId,
  chosen,
  onClear,
  onAdded,
}: {
  workbookId: string;
  sectionId: string;
  chosen: QuotedWords;
  onClear: () => void;
  onAdded: () => void;
}) {
  const [body, setBody] = useState('');
  const { pending, error, onSubmit } = useAction(async () => {
    await addComment(workbookId, { ...chosen, sectionId, body });
    setBody('');
    onAdded();
  });
  return (
    <form className="s-card s-card--flat flex flex-col gap-3 p-4" onSubmit={onSubmit}>
      <h2 className="s-h3">New comment</h2>
      {chosen.quote === '' ? (
        <p className="s-small s-muted">
          About the whole section. Select words in the text to comment on those.
        </p>
      ) : (
        <>
          <p className="line-clamp-4 break-words">“{chosen.quote}”</p>
          <div>
            <Button variant="ghost" onClick={onClear}>
              About the whole section instead
            </Button>
          </div>
        </>
      )}
      <Textarea
        label="Your comment"
        maxLength={4000}
        required
        value={body}
        error={error?.field('body') ?? error?.field('quote')}
        onChange={({ target }) => {
          setBody(target.value);
        }}
      />
      <div>
        <Button type="submit" variant="primary" loading={pending}>
          Add comment
        </Button>
      </div>
      <FormError>{error?.summary}</FormError>
    </form>
  );
}

/** One more reader for one section, such as a specialist from another cohort (FR-WBK-009). */
function SectionReviewer({
  workbookId,
  section: { id, title, reviewer },
  onChanged,
}: {
  workbookId: string;
  section: Section;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [isChoosing, setIsChoosing] = useState(false);
  return (
    <p className="flex flex-wrap items-center gap-x-3 pb-4">
      {reviewer && <span className="s-muted">{reviewer.fullName} reviews this section too.</span>}
      <Button
        variant="ghost"
        icon={<UserPlus size={20} strokeWidth={1.75} aria-hidden />}
        onClick={() => {
          setIsChoosing(true);
        }}
      >
        {reviewer ? 'Change' : 'Give this section to a reviewer'}
        {reviewer && <span className="sr-only"> who reviews this section</span>}
      </Button>
      {isChoosing && (
        <AssignDialog
          title={`Who else reviews ${title}?`}
          description="They get an email. They read and comment on this section, and see nothing else in the workbook."
          nobody="Only the staff of the cohort"
          current={reviewer?.id}
          onAssign={(staffId) => assignSection(workbookId, id, staffId)}
          onAssigned={() => {
            setIsChoosing(false);
            toast({ kind: 'success', title: 'Saved' });
            onChanged();
          }}
          onClose={() => {
            setIsChoosing(false);
          }}
        />
      )}
    </p>
  );
}

function ReadSection({
  workbook,
  section,
  onAssigned,
}: {
  workbook: Workbook;
  section: Section;
  onAssigned: () => void;
}) {
  const [round, setRound] = useState(0);
  const { looks } = useNews();
  const { data, error } = useLoaded(getComments, workbook.id, round + looks);
  const [chosen, setChosen] = useState(WHOLE_SECTION);
  const [openId, setOpenId] = useState<string>();
  useReadAbout({ sectionId: section.id });
  const threads = data?.threads.filter(({ sectionId }) => sectionId === section.id) ?? [];
  const onChanged = () => {
    setRound((before) => before + 1);
  };
  const onChoose = useCallback((quote: QuotedWords) => {
    setChosen(quote);
  }, []);
  return (
    <div className="flex flex-col gap-8 xl:flex-row">
      <article className="w-full max-w-[720px] min-w-0">
        <h2 className="s-h1 pb-4">{section.title}</h2>
        {workbook.mayAssign && (
          <SectionReviewer workbookId={workbook.id} section={section} onChanged={onAssigned} />
        )}
        {section.contentMd === '' ? (
          <p className="s-muted">Nothing is written here yet.</p>
        ) : (
          <CommentedText
            label={section.title}
            text={section.contentMd}
            threads={threads}
            openId={openId}
            onOpen={setOpenId}
            onChoose={onChoose}
          />
        )}
      </article>
      <CommentsBeside>
        {!data && <Waking error={error} />}
        {data?.mayComment && (
          <NewComment
            workbookId={workbook.id}
            sectionId={section.id}
            chosen={chosen}
            onClear={() => {
              setChosen(WHOLE_SECTION);
            }}
            onAdded={() => {
              setChosen(WHOLE_SECTION);
              onChanged();
            }}
          />
        )}
        <TextComments
          threads={threads}
          student={workbook.student}
          part={data?.mayComment ? 'staff' : 'reader'}
          openId={openId}
          onOpen={({ id }) => {
            setOpenId(id === openId ? undefined : id);
          }}
          onChanged={onChanged}
        />
      </CommentsBeside>
    </div>
  );
}

/** A student's workbook as it is now, to read and comment on (FR-WBK-009). */
export function ReadWorkbook({ id }: { id: string }) {
  const [round, setRound] = useState(0);
  const { data: workbook, error } = useLoaded(readWorkbook, id, round);
  const [sectionId, setSectionId] = useState(useSearchParams().get('comments'));
  if (!workbook) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const { sections } = workbook;
  const section = sections.find((one) => one.id === sectionId) ?? sections[0];
  return (
    <div className="flex flex-col gap-5 px-4 py-6 md:px-8">
      <div>
        <GhostLink href="/ops/cohorts">
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
          Students
        </GhostLink>
      </div>
      <header>
        <h1 className="s-h2 break-words">
          {workbook.title}, by {workbook.student}
        </h1>
        <p className="s-muted">
          {workbook.courseCode}. {countOf(workbook.wordCount, 'word')} so far.
        </p>
      </header>
      <nav aria-label="Sections" className="flex gap-1 overflow-x-auto">
        {sections.map((one) => (
          <button
            key={one.id}
            type="button"
            className="rail-link shrink-0 text-left"
            aria-current={one === section ? 'true' : undefined}
            onClick={() => {
              setSectionId(one.id);
            }}
          >
            {one.title}
          </button>
        ))}
      </nav>
      {section && (
        <ReadSection
          key={section.id}
          workbook={workbook}
          section={section}
          onAssigned={() => {
            setRound((before) => before + 1);
          }}
        />
      )}
    </div>
  );
}
