import {
  COURSE_CODES,
  MAX_RUBRIC_ROWS,
  MILESTONES,
  type CourseCode,
  type RubricRow,
} from '@studio/shared';
import { Button, Checkbox, Input, Select, Textarea } from '@studio/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
import type { DraftModule, DraftOutcome } from '../../../../../lib/builder.ts';
import { MILESTONE_NAMES } from '../../../../../lib/home.ts';
import { toField } from '../../../../../lib/live.ts';

const MILESTONE_OPTIONS = MILESTONES.map((value) => ({ value, label: MILESTONE_NAMES[value] }));

/** On a phone the form is below the list, so choosing something there brings it up. */
const comeIntoView = (form: HTMLElement | null) => {
  if (form && !matchMedia('(min-width: 1024px)').matches) form.scrollIntoView();
};
/** Something new starts with its title. */
const startHere = (title: HTMLInputElement | null) => {
  if (title?.value === '') title.focus();
};

/** Which courses students finish first (FR-CRS-003). */
export function Prerequisites({
  course,
  titles,
  chosen,
  onChange,
}: {
  course: CourseCode;
  titles: ReadonlyMap<CourseCode, string>;
  chosen: CourseCode[];
  onChange: (chosen: CourseCode[]) => void;
}) {
  const others = COURSE_CODES.filter((code) => code !== course);
  return (
    <fieldset className="s-card s-card--flat flex flex-col gap-2 p-5">
      <legend className="s-h3 float-left">Which courses come first?</legend>
      <p className="s-muted">Students see them on the course page as “Finish these first”.</p>
      {others.map((code) => (
        <Checkbox
          key={code}
          label={titles.get(code) ?? code}
          hint={code}
          checked={chosen.includes(code)}
          onCheckedChange={(isChosen) => {
            onChange(others.filter((one) => (one === code ? isChosen : chosen.includes(one))));
          }}
        />
      ))}
    </fieldset>
  );
}

export function ModuleForm({
  module,
  position,
  onChange,
}: {
  module: DraftModule;
  position: number;
  onChange: (module: DraftModule) => void;
}) {
  return (
    <section
      ref={comeIntoView}
      aria-label={`Module ${position}`}
      className="s-card s-card--flat flex scroll-mt-20 flex-col gap-5"
    >
      <h2 className="s-h3">Module {position}</h2>
      <Input
        ref={startHere}
        label="Title"
        value={module.title}
        maxLength={120}
        onChange={({ target }) => {
          onChange({ ...module, title: target.value });
        }}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          label="Word target"
          hint="Empty if there is nothing to write"
          inputMode="numeric"
          maxLength={5}
          value={module.wordTarget ?? ''}
          onChange={({ target }) => {
            const words = Number(target.value.replace(/\D/g, ''));
            onChange({ ...module, wordTarget: words > 0 ? words : null });
          }}
        />
        <Input
          label="Deadline"
          hint="Until midnight in Rwanda"
          type="date"
          value={module.dueAt ? toField(new Date(module.dueAt)).slice(0, 10) : ''}
          onChange={({ target }) => {
            onChange({
              ...module,
              dueAt: target.value ? `${target.value}T23:59:00+02:00` : null,
            });
          }}
        />
      </div>
      <Input
        label="Real-World Lens"
        hint="The practice or protocol at RCIL that this mirrors"
        value={module.realWorldLens ?? ''}
        maxLength={300}
        onChange={({ target }) => {
          onChange({ ...module, realWorldLens: target.value || null });
        }}
      />
    </section>
  );
}

const CELLS = [
  { key: 'criterion', header: 'What we look for' },
  { key: 'notYet', header: 'Not yet' },
  { key: 'meets', header: 'Meets it' },
  { key: 'further', header: 'Goes further' },
] as const satisfies { key: keyof RubricRow; header: string }[];

function Rubric({ rows, onChange }: { rows: RubricRow[]; onChange: (rows: RubricRow[]) => void }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="s-card s-card--flat flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="s-h3">
          Rubric
        </h2>
        <Button
          variant="ghost"
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          {...(rows.length >= MAX_RUBRIC_ROWS && {
            disabledReason: `A rubric can have ${MAX_RUBRIC_ROWS} rows`,
          })}
          onClick={() => {
            onChange([...rows, { criterion: '', notYet: '', meets: '', further: '' }]);
          }}
        >
          Add a row
        </Button>
      </div>
      {rows.length === 0 && (
        <p className="s-muted">
          Say what reviewers look for. Students see it before they send their work.
        </p>
      )}
      <ol className="divide-line divide-y">
        {rows.map((row, index) => (
          // Rows have no name of their own, and are only added at the end or taken away.
          <li key={index} className="rubric-row">
            {CELLS.map(({ key, header }) => (
              <Textarea
                key={key}
                label={header}
                rows={2}
                maxLength={500}
                value={row[key]}
                onChange={({ target }) => {
                  onChange(rows.with(index, { ...row, [key]: target.value }));
                }}
              />
            ))}
            <button
              type="button"
              className="builder__tool"
              aria-label={`Remove rubric row ${index + 1}`}
              onClick={() => {
                onChange(rows.filter((_, place) => place !== index));
              }}
            >
              <Trash2 size={18} strokeWidth={1.75} aria-hidden />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function OutcomeForm({
  outcome,
  code,
  onChange,
}: {
  outcome: DraftOutcome;
  code: string;
  onChange: (outcome: DraftOutcome) => void;
}) {
  return (
    <>
      <section
        ref={comeIntoView}
        aria-label={`Outcome ${code}`}
        className="s-card s-card--flat flex scroll-mt-20 flex-col gap-5"
      >
        <h2 className="s-h3">Outcome {code}</h2>
        <Input
          ref={startHere}
          label="Title"
          value={outcome.title}
          maxLength={120}
          onChange={({ target }) => {
            onChange({ ...outcome, title: target.value });
          }}
        />
        <Input
          label="What the student will be able to do"
          value={outcome.description}
          maxLength={300}
          onChange={({ target }) => {
            onChange({ ...outcome, description: target.value });
          }}
        />
        <div className="grid items-end gap-5 sm:grid-cols-2">
          <Select
            label="Milestone"
            value={outcome.milestone}
            options={MILESTONE_OPTIONS}
            onValueChange={(value) => {
              const milestone = MILESTONES.find((known) => known === value);
              if (milestone) onChange({ ...outcome, milestone });
            }}
          />
          <Checkbox
            label="Needed for the milestone"
            checked={outcome.required}
            onCheckedChange={(required) => {
              onChange({ ...outcome, required });
            }}
          />
        </div>
      </section>
      <Rubric
        rows={outcome.rubric}
        onChange={(rubric) => {
          onChange({ ...outcome, rubric });
        }}
      />
    </>
  );
}
