import { Button } from '@studio/ui';
import { CircleCheck } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useId, useState } from 'react';
import { FormError } from '../../../../../components/form-parts.tsx';
import { OpenResource } from '../../../../../components/teaching-file.tsx';
import { useAction } from '../../../../../lib/hooks.ts';
import { answerQuestion, type Lesson, type Question } from '../../../../../lib/learning.ts';
import { aboutFile } from '../../../../../lib/resources.ts';

// Without something to show meanwhile, the page before would stay, and take what is typed.
const ReadOnly = dynamic(
  async () => (await import('../../../studio/workbook/[id]/editor.tsx')).ReadOnly,
  { loading: () => <p className="s-muted">One moment...</p> },
);

/** A question with one right answer. Nobody else sees what was chosen (FR-SLS-005). */
function QuestionCard({
  trackId,
  question: { id, question, options, answer },
  onAnswered,
}: {
  trackId: string;
  question: Question;
  onAnswered: () => void;
}) {
  const name = useId();
  const [chosen, setChosen] = useState(answer?.chosen);
  const [isMissing, setIsMissing] = useState(false);
  const { pending, error, run } = useAction(async () => {
    setIsMissing(chosen === undefined);
    if (chosen === undefined) return;
    await answerQuestion(trackId, id, chosen);
    onAnswered();
  });
  // Another choice is only judged once it is sent.
  const judged = answer && answer.chosen === chosen ? answer : undefined;
  return (
    <form
      className="s-card s-card--flat p-6"
      onSubmit={(event) => {
        event.preventDefault();
        run();
      }}
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="s-h3 mb-4 break-words">{question}</legend>
        {options.map((option, index) => {
          const isRight = judged?.correct && index === chosen;
          return (
            <label key={index} className="option" data-right={isRight || undefined}>
              <input
                type="radio"
                name={name}
                checked={chosen === index}
                onChange={() => {
                  setChosen(index);
                  setIsMissing(false);
                }}
              />
              <span className="min-w-0 flex-1 break-words">{option}</span>
              {isRight && <CircleCheck size={22} strokeWidth={1.75} aria-hidden />}
            </label>
          );
        })}
      </fieldset>
      <div role="status" className="mt-4">
        {judged && (
          <p className="break-words">
            <strong>{judged.correct ? 'Yes, that’s the one.' : 'Not quite.'}</strong>{' '}
            {judged.explanation}
          </p>
        )}
      </div>
      <FormError>{isMissing ? 'Choose an answer first' : error?.message}</FormError>
      {!judged?.correct && (
        <div className="mt-2">
          <Button type="submit" loading={pending}>
            Check my answer
          </Button>
        </div>
      )}
    </form>
  );
}

export function LessonView({
  trackId,
  lesson,
  hasNext,
  onAnswered,
  onNext,
  onComplete,
}: {
  trackId: string;
  lesson: Lesson;
  hasNext: boolean;
  onAnswered: () => void;
  onNext: () => void;
  onComplete: () => Promise<void>;
}) {
  const { title, body, files, questions, done } = lesson;
  const { pending, error, run } = useAction(onComplete);
  return (
    <article className="flex max-w-[800px] min-w-0 flex-col gap-6">
      <h2 className="s-h1 break-words">{title}</h2>
      {body && <ReadOnly label={title} text={body} />}
      {files.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-bold">Files</h3>
          <ul className="s-card s-card--flat divide-line flex flex-col divide-y">
            {files.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
                <span className="flex min-w-0 flex-[1_1_220px] flex-col">
                  <span className="font-bold break-words">{file.title}</span>
                  <span className="s-small s-muted">{aboutFile(file)}</span>
                </span>
                <OpenResource resource={file} about={title} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {questions.map((question) => (
        <QuestionCard
          key={question.id}
          trackId={trackId}
          question={question}
          onAnswered={onAnswered}
        />
      ))}
      <div className="flex flex-wrap items-center gap-4">
        {!done && (
          <Button variant="primary" loading={pending} onClick={run}>
            Mark lesson complete
          </Button>
        )}
        {done && (
          <p className="text-ok flex items-center gap-2 font-bold">
            <CircleCheck size={22} strokeWidth={1.75} aria-hidden />
            You finished this lesson
          </p>
        )}
        {done && hasNext && <Button onClick={onNext}>Next lesson</Button>}
      </div>
      <FormError>{error?.message}</FormError>
    </article>
  );
}
