import { Button, Dialog, Input, Select, Textarea } from '@studio/ui';
import { useState } from 'react';
import { ProgressBar } from '../../../../../components/class-progress.tsx';
import { FormError } from '../../../../../components/form-parts.tsx';
import { OpenResource } from '../../../../../components/teaching-file.tsx';
import { useChange } from '../../../../../components/use-change.ts';
import { countOf } from '../../../../../lib/courses.ts';
import { useAction } from '../../../../../lib/hooks.ts';
import {
  addExercise,
  openExercise,
  type LiveConsole,
  type LiveFile,
} from '../../../../../lib/live.ts';

const NO_FILE = 'none';
const numberIn = (text: string) => (text.trim() === '' ? null : Number(text));
const isNoNumber = (text: string) => Number.isNaN(numberIn(text) ?? 0);

function AddDialog({
  sessionId,
  isForStaff,
  files,
  onClose,
  onAdded,
}: {
  sessionId: string;
  isForStaff: boolean;
  files: LiveFile[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [words, setWords] = useState('');
  const [minutes, setMinutes] = useState('');
  const [fileId, setFileId] = useState(NO_FILE);
  const [isChecked, setIsChecked] = useState(false);
  const { pending, error, run } = useAction(async () => {
    setIsChecked(true);
    if (isNoNumber(words) || isNoNumber(minutes)) return;
    await addExercise(sessionId, {
      title,
      prompt,
      wordTarget: numberIn(words),
      minutes: numberIn(minutes),
      resourceId: fileId === NO_FILE ? null : fileId,
    });
    onAdded();
  });
  const problemWith = (name: string, text: string) =>
    ((isChecked && isNoNumber(text)) || error?.field(name)) &&
    'Type a whole number, or leave this empty';
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Add an exercise"
      description={
        isForStaff
          ? 'Your colleagues see it once you open it. They work on paper or together, and say when they are done.'
          : 'Students see it once you open it. Their answers go into their own workbooks.'
      }
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            Add the exercise
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Input
        label="Title"
        value={title}
        maxLength={200}
        error={error?.field('title')}
        onChange={({ target }) => {
          setTitle(target.value);
        }}
      />
      <Textarea
        label="What to do"
        value={prompt}
        maxLength={4000}
        rows={4}
        error={error?.field('prompt')}
        onChange={({ target }) => {
          setPrompt(target.value);
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Words to aim for"
          hint="You can leave this empty"
          inputMode="numeric"
          value={words}
          error={problemWith('wordTarget', words) || undefined}
          onChange={({ target }) => {
            setWords(target.value);
          }}
        />
        <Input
          label="Minutes"
          hint="You can leave this empty"
          inputMode="numeric"
          value={minutes}
          error={problemWith('minutes', minutes) || undefined}
          onChange={({ target }) => {
            setMinutes(target.value);
          }}
        />
      </div>
      {files.length > 0 && (
        <Select
          label="File to work with"
          value={fileId}
          options={[
            { value: NO_FILE, label: 'No file' },
            ...files.map(({ id, title: name }) => ({ value: id, label: name })),
          ]}
          onValueChange={setFileId}
        />
      )}
      <FormError>{error?.summary}</FormError>
    </Dialog>
  );
}

function ExerciseCard({
  exercise,
  isLive,
  isOther,
  onChanged,
}: {
  exercise: LiveConsole['exercises'][number];
  isLive: boolean;
  /** Another one is open. */
  isOther: boolean;
  onChanged: () => void;
}) {
  const { id, title, prompt, file, wordTarget, minutes, openedAt, closedAt, counts } = exercise;
  const isOpen = openedAt !== null && closedAt === null;
  const { pending, run } = useChange(onChanged);
  const facts = [
    wordTarget !== null && countOf(wordTarget, 'word'),
    minutes !== null && countOf(minutes, 'minute'),
  ].filter(Boolean);
  return (
    <li className="flex flex-col items-start gap-3 py-5 first:pt-0 last:pb-0">
      <p className="s-small s-muted">
        {isOpen ? 'Exercise open now' : openedAt ? 'Closed' : 'Not opened yet'}
      </p>
      <h3 className="s-h3 break-words">{title}</h3>
      <p className="break-words whitespace-pre-line">{prompt}</p>
      {facts.length > 0 && <p className="s-small s-muted">{facts.join(', ')}</p>}
      {openedAt && !isOpen && <ProgressBar counts={counts} />}
      <span className="flex flex-wrap gap-2">
        {isLive && (
          <Button
            variant={isOpen || isOther || openedAt ? 'secondary' : 'primary'}
            loading={pending}
            aria-label={`${isOpen ? 'Close exercise' : 'Open exercise'}: ${title}`}
            onClick={() => {
              run(() => openExercise(id, !isOpen));
            }}
          >
            {isOpen ? 'Close exercise' : openedAt ? 'Open it again' : 'Open exercise'}
          </Button>
        )}
        {file && <OpenResource resource={file} about="The file for this exercise" />}
      </span>
    </li>
  );
}

export function Exercises({ data, onChanged }: { data: LiveConsole; onChanged: () => void }) {
  const [isAdding, setIsAdding] = useState(false);
  const { session, exercises, files } = data;
  const isLive = session.status === 'live';
  const open = exercises.find(({ openedAt, closedAt }) => openedAt && !closedAt);
  const close = () => {
    setIsAdding(false);
  };
  return (
    <section className="s-card s-card--flat flex flex-col gap-4 p-5">
      <h2 className="s-h3">Exercises</h2>
      {exercises.length === 0 ? (
        <p className="s-muted">No exercise yet. One question is enough to start with.</p>
      ) : (
        <ul className="divide-line flex flex-col divide-y">
          {exercises.map((exercise) => (
            <ExerciseCard
              key={exercise.id}
              exercise={exercise}
              isLive={isLive}
              isOther={open !== undefined && open.id !== exercise.id}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}
      {(isLive || session.status === 'scheduled') && (
        <div>
          <Button
            onClick={() => {
              setIsAdding(true);
            }}
          >
            Add an exercise
          </Button>
        </div>
      )}
      {isAdding && (
        <AddDialog
          sessionId={session.id}
          isForStaff={session.classOf === null}
          files={files}
          onClose={close}
          onAdded={() => {
            close();
            onChanged();
          }}
        />
      )}
    </section>
  );
}
