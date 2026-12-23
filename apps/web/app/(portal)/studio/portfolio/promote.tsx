import { Button, Checkbox, Input } from '@studio/ui';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { Paper } from '../../../../components/paper.tsx';
import { countOf } from '../../../../lib/courses.ts';
import { useAction } from '../../../../lib/hooks.ts';
import {
  previewPaper,
  sendPaper,
  supports,
  type MyPaper,
  type PaperView,
  type PortfolioCourse,
} from '../../../../lib/publishing.ts';

const GATHERING_MS = 1_700;
const MOST_FLYING = 8;
const isStill = () =>
  document.documentElement.dataset['effects'] === 'reduced' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

type Step = 'choose' | 'gather' | 'read';
const TITLES: Record<Step, string> = {
  choose: 'What goes into your paper?',
  gather: 'Bringing your work together',
  read: 'Read it the way others will',
};

function useMembers(ids: string[]) {
  const [members, setMembers] = useState(() => new Set(ids));
  const toggle = (id: string, isIn: boolean) => {
    setMembers((before) => {
      const next = new Set(before);
      if (isIn) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  // In the order of the course, whatever was ticked first.
  return { has: (id: string) => members.has(id), all: ids.filter((id) => members.has(id)), toggle };
}

/** Choose, watch it come together, read it, send it (FR-PUB-002). The API checks it all again. */
export function Promote({
  course,
  earlier,
  onSent,
  onClose,
}: {
  course: PortfolioCourse;
  /** The paper that came back with a request for a change. */
  earlier: MyPaper | undefined;
  onSent: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>('choose');
  const [title, setTitle] = useState(earlier?.title ?? '');
  const sections = useMembers(course.sections.map(({ id }) => id));
  const evidence = useMembers(course.evidence.map(({ id }) => id));
  const [paper, setPaper] = useState<PaperView>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Whoever cannot see the page change hears where they are now.
    if (step !== 'gather') {
      heading.current?.focus();
      scrollTo(0, 0);
    }
  }, [step]);

  const choice = {
    enrollmentId: course.enrollmentId,
    title,
    sections: sections.all,
    evidence: evidence.all,
  };
  const preview = useAction(async () => {
    setPaper(await previewPaper(choice));
    if (!isStill()) {
      setStep('gather');
      await wait(GATHERING_MS);
    }
    setStep('read');
  });
  const sending = useAction(async () => {
    await sendPaper(choice);
    onSent();
  });
  const modules = Map.groupBy(course.sections, ({ module }) => module);
  const chosen = course.sections.filter(({ id }) => sections.has(id));

  return (
    <div className="flex max-w-[1000px] flex-col gap-7 px-5 py-6 pb-12 md:px-8">
      <div className="flex flex-col items-start gap-3">
        <Button
          variant="ghost"
          icon={<ArrowLeft size={20} strokeWidth={1.75} aria-hidden />}
          onClick={() => {
            if (step === 'choose') onClose();
            else setStep('choose');
          }}
        >
          {step === 'choose' ? 'Back to your portfolio' : 'Change what is in it'}
        </Button>
        <p className="s-small s-muted">
          {course.title}, step {step === 'choose' ? 1 : 2} of 2
        </p>
        <h1 ref={heading} tabIndex={-1} className="s-h1 outline-none">
          {TITLES[step]}
        </h1>
      </div>

      {step === 'choose' && (
        <form noValidate className="flex flex-col gap-7" onSubmit={preview.onSubmit}>
          <Input
            label="Title"
            hint="What you found out, in one line"
            value={title}
            maxLength={200}
            required
            error={preview.error?.field('title')}
            onChange={({ target }) => {
              setTitle(target.value);
            }}
          />
          <fieldset className="flex flex-col gap-5">
            <legend className="s-h3 pb-2">From your workbook</legend>
            {[...modules].map(([module, written]) => (
              <div key={module} role="group" aria-label={module} className="flex flex-col gap-1">
                <p className="font-bold">{module}</p>
                {written.map(({ id, title: name, words }) => (
                  <Checkbox
                    key={id}
                    label={name}
                    hint={countOf(words, 'word')}
                    checked={sections.has(id)}
                    onCheckedChange={(isIn) => {
                      sections.toggle(id, isIn);
                    }}
                  />
                ))}
              </div>
            ))}
            {preview.error?.field('sections') && (
              <p className="s-error">{preview.error.field('sections')}</p>
            )}
          </fieldset>
          <fieldset className="flex flex-col gap-1">
            <legend className="s-h3 pb-2">Verified evidence</legend>
            {course.evidence.map(({ id, title: name, outcomes }) => (
              <Checkbox
                key={id}
                label={name}
                hint={supports(outcomes)}
                checked={evidence.has(id)}
                onCheckedChange={(isIn) => {
                  evidence.toggle(id, isIn);
                }}
              />
            ))}
          </fieldset>
          <p className="rounded-2xl bg-(--disc) p-4">
            Before you go on, make sure the text names nobody who did not agree to be named, and no
            exact place that needs protection.
          </p>
          <FormError>{preview.error?.summary}</FormError>
          <div>
            <Button type="submit" variant="primary" className="gold" loading={preview.pending}>
              Bring it together
            </Button>
          </div>
        </form>
      )}

      {step === 'gather' && (
        <div className="gathering" aria-hidden>
          {chosen.slice(0, MOST_FLYING).map(({ id, title: name }) => (
            <span key={id} className="gathering__part">
              {name}
            </span>
          ))}
          <div className="gathering__page" />
        </div>
      )}

      {step === 'read' && paper && (
        <>
          <p className="s-muted">
            This is a copy of your work as it is now. Changes in your workbook after this do not
            reach it.
          </p>
          <div className="desk">
            <Paper paper={paper} byline=", RCIL research trainee" />
          </div>
          <FormError>{sending.error?.message}</FormError>
          <div className="flex flex-col items-start gap-3">
            <Button
              variant="primary"
              className="gold"
              loading={sending.pending}
              onClick={sending.run}
            >
              Send it for approval
            </Button>
            <p className="s-small s-muted">
              Your course lead reads it first. Nothing is public until you say so.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
