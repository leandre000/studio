import { MAX_MODULES, MAX_OUTCOMES } from '@studio/shared';
import { Button, Dialog } from '@studio/ui';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  moved,
  newModule,
  newOutcome,
  type Content,
  type DraftModule,
} from '../../../../../lib/builder.ts';

/** What is open on the right. Without a `key`, the module itself. */
export interface Selection {
  moduleId: string;
  key?: string;
}

/** Up, down and away. Buttons, so that it works without dragging. */
function Tools({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <span className="flex">
      <button
        type="button"
        className="builder__tool"
        aria-label={`Move up: ${name}`}
        aria-disabled={index === 0}
        onClick={() => {
          if (index > 0) onMove(-1);
        }}
      >
        <ChevronUp size={20} strokeWidth={1.75} aria-hidden />
      </button>
      <button
        type="button"
        className="builder__tool"
        aria-label={`Move down: ${name}`}
        aria-disabled={index === count - 1}
        onClick={() => {
          if (index < count - 1) onMove(1);
        }}
      >
        <ChevronDown size={20} strokeWidth={1.75} aria-hidden />
      </button>
      <button
        type="button"
        className="builder__tool"
        aria-label={`Remove: ${name}`}
        onClick={onRemove}
      >
        <Trash2 size={18} strokeWidth={1.75} aria-hidden />
      </button>
    </span>
  );
}

function OutlineModule({
  module,
  index,
  count,
  selection,
  onSelect,
  onChange,
  onMove,
  onRemove,
}: {
  module: DraftModule;
  index: number;
  count: number;
  selection: Selection | undefined;
  onSelect: (selection: Selection) => void;
  onChange: (module: DraftModule) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: (what: Selection) => void;
}) {
  const isHere = selection?.moduleId === module.id;
  const name = module.title || 'Module without a title';
  return (
    <li className="flex flex-col">
      <div className="builder__row" data-current={isHere && !selection.key}>
        <button
          type="button"
          className="builder__name"
          aria-current={isHere && !selection.key}
          onClick={() => {
            onSelect({ moduleId: module.id });
          }}
        >
          {index + 1}. {name}
        </button>
        {isHere && !selection.key && (
          <Tools
            name={name}
            index={index}
            count={count}
            onMove={onMove}
            onRemove={() => {
              onRemove({ moduleId: module.id });
            }}
          />
        )}
      </div>
      <ul>
        {module.outcomes.map(({ key, title }, place) => {
          const isOpen = isHere && selection.key === key;
          const outcome = title || 'Outcome without a title';
          return (
            <li key={key} className="builder__row" data-current={isOpen}>
              <button
                type="button"
                className="builder__name builder__name--outcome"
                aria-current={isOpen}
                onClick={() => {
                  onSelect({ moduleId: module.id, key });
                }}
              >
                <span className="s-muted font-mono">
                  {index + 1}.{place + 1}
                </span>{' '}
                {outcome}
              </button>
              {isOpen && (
                <Tools
                  name={outcome}
                  index={place}
                  count={module.outcomes.length}
                  onMove={(by) => {
                    onChange({ ...module, outcomes: moved(module.outcomes, place, by) });
                  }}
                  onRemove={() => {
                    onRemove({ moduleId: module.id, key });
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      <div>
        <Button
          variant="ghost"
          aria-label={`Add outcome to ${name}`}
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          {...(module.outcomes.length >= MAX_OUTCOMES && {
            disabledReason: `A module can have ${MAX_OUTCOMES} outcomes`,
          })}
          onClick={() => {
            const outcome = newOutcome();
            onChange({ ...module, outcomes: [...module.outcomes, outcome] });
            onSelect({ moduleId: module.id, key: outcome.key });
          }}
        >
          Add outcome
        </Button>
      </div>
    </li>
  );
}

/** The modules and outcomes of a draft, in order. */
export function Outline({
  content,
  selection,
  onSelect,
  onChange,
}: {
  content: Content;
  selection: Selection | undefined;
  onSelect: (selection: Selection | undefined) => void;
  onChange: (content: Content) => void;
}) {
  const { modules } = content;
  const [removing, setRemoving] = useState<Selection>();
  const target = modules.find(({ id }) => id === removing?.moduleId);
  const outcome = target?.outcomes.find(({ key }) => key === removing?.key);

  const remove = () => {
    onChange({
      ...content,
      modules: removing?.key
        ? modules.map((module) =>
            module === target
              ? { ...module, outcomes: module.outcomes.filter((one) => one !== outcome) }
              : module,
          )
        : modules.filter((module) => module !== target),
    });
    onSelect(removing?.key ? { moduleId: removing.moduleId } : undefined);
    setRemoving(undefined);
  };

  return (
    <nav aria-labelledby="outline" className="s-card s-card--flat flex flex-col gap-3 p-4">
      <h2 id="outline" className="s-h3 px-2">
        Modules
      </h2>
      <button
        type="button"
        className="builder__row builder__name"
        data-current={selection === undefined}
        aria-current={selection === undefined}
        onClick={() => {
          onSelect(undefined);
        }}
      >
        Before this course
      </button>
      <ol className="flex flex-col gap-3">
        {modules.map((module, index) => (
          <OutlineModule
            key={module.id}
            module={module}
            index={index}
            count={modules.length}
            selection={selection}
            onSelect={onSelect}
            onChange={(next) => {
              onChange({ ...content, modules: modules.with(index, next) });
            }}
            onMove={(by) => {
              onChange({ ...content, modules: moved(modules, index, by) });
            }}
            onRemove={setRemoving}
          />
        ))}
      </ol>
      <div>
        <Button
          variant="ghost"
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          {...(modules.length >= MAX_MODULES && {
            disabledReason: `A course can have ${MAX_MODULES} modules`,
          })}
          onClick={() => {
            const module = newModule();
            onChange({ ...content, modules: [...modules, module] });
            onSelect({ moduleId: module.id });
          }}
        >
          Add module
        </Button>
      </div>
      {target && (
        <Dialog
          open
          onOpenChange={() => {
            setRemoving(undefined);
          }}
          title={removing?.key ? 'Remove this outcome?' : 'Remove this module?'}
          description={
            removing?.key
              ? `${outcome?.title ?? 'The outcome'} and its rubric leave this draft.`
              : `${target.title || 'The module'} leaves this draft, with its outcomes and rubrics.`
          }
          actions={
            <>
              <Button variant="danger" onClick={remove}>
                Remove it
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setRemoving(undefined);
                }}
              >
                Keep it
              </Button>
            </>
          }
        />
      )}
    </nav>
  );
}
