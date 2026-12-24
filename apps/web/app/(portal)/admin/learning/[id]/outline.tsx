import { MAX_LESSONS, type TrackContent } from '@studio/shared';
import { Button, Dialog } from '@studio/ui';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { OrderTools } from '../../../../../components/order-tools.tsx';
import { moved } from '../../../../../lib/builder.ts';
import { newLesson } from '../../../../../lib/learning.ts';

/** The lessons of a draft, in order. */
export function LessonOutline({
  content,
  openId,
  onOpen,
  onChange,
}: {
  content: TrackContent;
  openId: string | undefined;
  onOpen: (id: string | undefined) => void;
  onChange: (content: TrackContent) => void;
}) {
  const { lessons } = content;
  const [removingId, setRemovingId] = useState<string>();
  const removing = lessons.find(({ id }) => id === removingId);
  const stop = () => {
    setRemovingId(undefined);
  };
  return (
    <nav aria-labelledby="outline" className="s-card s-card--flat flex flex-col gap-3 p-4">
      <h2 id="outline" className="s-h3 px-2">
        Lessons
      </h2>
      <button
        type="button"
        className="builder__row builder__name"
        data-current={openId === undefined}
        aria-current={openId === undefined}
        onClick={() => {
          onOpen(undefined);
        }}
      >
        About these lessons
      </button>
      <ol>
        {lessons.map(({ id, title }, index) => {
          const isOpen = id === openId;
          const name = title || 'Lesson without a title';
          return (
            <li key={id} className="builder__row" data-current={isOpen}>
              <button
                type="button"
                className="builder__name"
                aria-current={isOpen}
                onClick={() => {
                  onOpen(id);
                }}
              >
                {index + 1}. {name}
              </button>
              {isOpen && (
                <OrderTools
                  name={name}
                  index={index}
                  count={lessons.length}
                  onMove={(by) => {
                    onChange({ ...content, lessons: moved(lessons, index, by) });
                  }}
                  onRemove={() => {
                    setRemovingId(id);
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
      <div>
        <Button
          variant="ghost"
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          {...(lessons.length >= MAX_LESSONS && {
            disabledReason: `There can be ${MAX_LESSONS} lessons`,
          })}
          onClick={() => {
            const lesson = newLesson();
            onChange({ ...content, lessons: [...lessons, lesson] });
            onOpen(lesson.id);
          }}
        >
          Add lesson
        </Button>
      </div>
      {removing && (
        <Dialog
          open
          onOpenChange={stop}
          title="Remove this lesson?"
          description={`${removing.title || 'The lesson'} leaves this draft, with its questions.`}
          actions={
            <>
              <Button
                variant="danger"
                onClick={() => {
                  onChange({ ...content, lessons: lessons.filter((one) => one !== removing) });
                  onOpen(undefined);
                  stop();
                }}
              >
                Remove it
              </Button>
              <Button variant="ghost" onClick={stop}>
                Keep it
              </Button>
            </>
          }
        />
      )}
    </nav>
  );
}
