import {
  MAX_LESSON_FILES,
  MAX_OPTIONS,
  MAX_QUESTIONS,
  MAX_SKILLS,
  type LessonQuestion,
  type TrackContent,
  type TrackLesson,
} from '@studio/shared';
import { Button, Input, Select, Switch, Textarea } from '@studio/ui';
import { Plus, Trash2, Upload } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { TrackFile, TrackVersion } from '../../../../../lib/learning.ts';
import { aboutFile, NOT_SCANNED, stateOf } from '../../../../../lib/resources.ts';
import { useSending } from '../../../ops/resources/use-sending.ts';

// Without something to show meanwhile, the page before would stay, and take what is typed.
const TextEditor = dynamic(
  async () => (await import('../../../studio/workbook/[id]/editor.tsx')).TextEditor,
  { loading: () => <p className="s-muted">One moment...</p> },
);
const AddDialog = dynamic(
  async () => (await import('../../../ops/resources/add-dialog.tsx')).AddDialog,
);

/** Something new starts with its title. */
const startHere = (title: HTMLInputElement | null) => {
  if (title?.value === '') title.focus();
};

export function TrackForm({
  content,
  onChange,
}: {
  content: TrackContent;
  onChange: (content: TrackContent) => void;
}) {
  // As it is typed. Read back from the list, a comma at the end would go away at once.
  const [skills, setSkills] = useState(content.skills.join(', '));
  return (
    <section
      aria-label="About these lessons"
      className="s-card s-card--flat flex scroll-mt-20 flex-col gap-5"
    >
      <h2 className="s-h3">About these lessons</h2>
      <Input
        ref={startHere}
        label="Title"
        value={content.title}
        maxLength={120}
        onChange={({ target }) => {
          onChange({ ...content, title: target.value });
        }}
      />
      <Input
        label="What they are about"
        hint="One sentence, shown on the card"
        value={content.summary}
        maxLength={200}
        onChange={({ target }) => {
          onChange({ ...content, summary: target.value });
        }}
      />
      <Input
        label="Skills"
        hint={`Up to ${MAX_SKILLS}, with commas between them, such as: giving feedback, R basics`}
        value={skills}
        maxLength={200}
        onChange={({ target }) => {
          setSkills(target.value);
          const names = target.value.split(',').map((name) => name.trim().slice(0, 40));
          onChange({
            ...content,
            skills: [...new Set(names.filter(Boolean))].slice(0, MAX_SKILLS),
          });
        }}
      />
      <Switch
        label="Mandatory"
        hint="Course leads and administrators then see who finished them"
        checked={content.mandatory}
        onCheckedChange={(mandatory) => {
          onChange({ ...content, mandatory });
        }}
      />
    </section>
  );
}

function QuestionForm({
  position,
  question,
  onChange,
  onRemove,
}: {
  position: number;
  question: LessonQuestion;
  onChange: (question: LessonQuestion) => void;
  onRemove: () => void;
}) {
  const { options, correct } = question;
  return (
    <section
      aria-label={`Question ${position}`}
      className="s-card s-card--flat flex flex-col gap-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="s-h3">Question {position}</h2>
        <button
          type="button"
          className="builder__tool"
          aria-label={`Remove question ${position}`}
          onClick={onRemove}
        >
          <Trash2 size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <Input
        ref={startHere}
        label="Question"
        value={question.question}
        maxLength={300}
        onChange={({ target }) => {
          onChange({ ...question, question: target.value });
        }}
      />
      {options.map((option, index) => (
        // Answers have no name of their own, and are only added at the end or taken away.
        <div key={index} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input
              label={`Answer ${index + 1}`}
              value={option}
              maxLength={200}
              onChange={({ target }) => {
                onChange({ ...question, options: options.with(index, target.value) });
              }}
            />
          </div>
          {options.length > 2 && (
            <button
              type="button"
              className="builder__tool"
              aria-label={`Remove answer ${index + 1} of question ${position}`}
              onClick={() => {
                onChange({
                  ...question,
                  options: options.filter((_, place) => place !== index),
                  correct: correct === index ? 0 : correct - (index < correct ? 1 : 0),
                });
              }}
            >
              <Trash2 size={18} strokeWidth={1.75} aria-hidden />
            </button>
          )}
        </div>
      ))}
      <div>
        <Button
          variant="ghost"
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          {...(options.length >= MAX_OPTIONS && {
            disabledReason: `A question can have ${MAX_OPTIONS} answers`,
          })}
          onClick={() => {
            onChange({ ...question, options: [...options, ''] });
          }}
        >
          Add an answer
        </Button>
      </div>
      <Select
        label="Which one is right?"
        value={String(correct)}
        options={options.map((option, index) => ({
          value: String(index),
          label: `${index + 1}. ${option || 'Not written yet'}`,
        }))}
        onValueChange={(value) => {
          onChange({ ...question, correct: Number(value) });
        }}
      />
      <Textarea
        label="Why"
        hint="Shown after each answer, also a wrong one"
        rows={2}
        maxLength={500}
        value={question.explanation}
        onChange={({ target }) => {
          onChange({ ...question, explanation: target.value });
        }}
      />
    </section>
  );
}

function Files({
  lesson,
  version,
  reload,
  onChange,
}: {
  lesson: TrackLesson;
  version: TrackVersion;
  reload: () => void;
  onChange: (files: string[]) => void;
}) {
  const { sending, send } = useSending(reload);
  const [isAdding, setIsAdding] = useState(false);
  const known = new Map(version.files.map((file): [string, TrackFile] => [file.id, file]));
  const others = version.files.filter(
    ({ id, state }) => state === 'ready' && !lesson.files.includes(id),
  );
  const isFull = lesson.files.length >= MAX_LESSON_FILES;
  return (
    <section aria-label="Files" className="s-card s-card--flat flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="s-h3">Files</h2>
        {version.uploadsOpen && (
          <Button
            variant="ghost"
            icon={<Upload size={18} strokeWidth={1.75} aria-hidden />}
            {...(isFull && { disabledReason: `A lesson can have ${MAX_LESSON_FILES} files` })}
            onClick={() => {
              setIsAdding(true);
            }}
          >
            Add a file
          </Button>
        )}
      </div>
      {version.uploadsOpen && version.scanning !== 'on' && (
        <p className="s-hint">{NOT_SCANNED[version.scanning]}</p>
      )}
      <ul className="divide-line divide-y">
        {lesson.files.map((id) => {
          const file = known.get(id);
          const title = file?.title ?? 'A new file';
          return (
            <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="flex min-w-0 flex-[1_1_200px] flex-col">
                <span className="font-bold break-words">{title}</span>
                {file && (
                  <span className="s-small s-muted">
                    {aboutFile(file)}. {stateOf(file, sending.get(id), 'Staff')}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="builder__tool"
                aria-label={`Take ${title} out of this lesson`}
                onClick={() => {
                  onChange(lesson.files.filter((one) => one !== id));
                }}
              >
                <Trash2 size={18} strokeWidth={1.75} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {others.length > 0 && !isFull && (
        <Select
          label="Or use a file from another lesson"
          value=""
          placeholder="Choose a file"
          options={others.map(({ id, title }) => ({ value: id, label: title }))}
          onValueChange={(id) => {
            onChange([...lesson.files, id]);
          }}
        />
      )}
      {isAdding && (
        <AddDialog
          trackId={version.trackId}
          maxMegabytes={version.maxMegabytes}
          onStarted={(slot, file) => {
            setIsAdding(false);
            onChange([...lesson.files, slot.id]);
            void send(slot, file);
          }}
          onClose={() => {
            setIsAdding(false);
          }}
        />
      )}
    </section>
  );
}

export function LessonForm({
  position,
  lesson,
  version,
  reload,
  onChange,
}: {
  position: number;
  lesson: TrackLesson;
  version: TrackVersion;
  reload: () => void;
  onChange: (changed: Partial<TrackLesson>) => void;
}) {
  const { questions } = lesson;
  return (
    <>
      <section
        aria-label={`Lesson ${position}`}
        className="s-card s-card--flat flex scroll-mt-20 flex-col gap-5"
      >
        <h2 className="s-h3">Lesson {position}</h2>
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_140px]">
          <Input
            ref={startHere}
            label="Title"
            value={lesson.title}
            maxLength={120}
            onChange={({ target }) => {
              onChange({ title: target.value });
            }}
          />
          <Input
            label="Minutes"
            inputMode="numeric"
            maxLength={3}
            value={lesson.minutes ?? ''}
            onChange={({ target }) => {
              const minutes = Math.min(600, Number(target.value.replace(/\D/g, '')));
              onChange({ minutes: minutes > 0 ? minutes : null });
            }}
          />
        </div>
        <div className="lesson-editor flex flex-col gap-2">
          <h3 className="font-bold">What staff read</h3>
          <TextEditor
            label="What staff read"
            text={lesson.body}
            onChange={(body) => {
              onChange({ body });
            }}
          />
        </div>
      </section>
      <Files
        lesson={lesson}
        version={version}
        reload={reload}
        onChange={(files) => {
          onChange({ files });
        }}
      />
      {questions.map((question, index) => (
        <QuestionForm
          key={question.id}
          position={index + 1}
          question={question}
          onChange={(next) => {
            onChange({ questions: questions.with(index, next) });
          }}
          onRemove={() => {
            onChange({ questions: questions.filter((one) => one !== question) });
          }}
        />
      ))}
      <div>
        <Button
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          {...(questions.length >= MAX_QUESTIONS && {
            disabledReason: `A lesson can have ${MAX_QUESTIONS} questions`,
          })}
          onClick={() => {
            onChange({
              questions: [
                ...questions,
                {
                  id: crypto.randomUUID(),
                  question: '',
                  options: ['', ''],
                  correct: 0,
                  explanation: '',
                },
              ],
            });
          }}
        >
          Add a question
        </Button>
      </div>
    </>
  );
}
