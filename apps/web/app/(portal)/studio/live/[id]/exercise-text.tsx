import { OpenResource } from '../../../../../components/teaching-file.tsx';
import { countOf, inKigali } from '../../../../../lib/courses.ts';
import type { Exercise } from '../../../../../lib/live.ts';

const CLOCK = inKigali({ hour: '2-digit', minute: '2-digit' });

/** What to do, how much, and until when. */
export function ExerciseText({ exercise }: { exercise: Exercise }) {
  const { title, prompt, file, wordTarget, minutes, openedAt, closedAt } = exercise;
  const until =
    openedAt !== null &&
    minutes !== null &&
    CLOCK.format(new Date(Date.parse(openedAt) + minutes * 60_000));
  const facts = [
    wordTarget !== null && `Aim for ${countOf(wordTarget, 'word')}`,
    closedAt !== null ? 'This exercise is closed' : until && `Time until ${until}`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col items-start gap-3">
      <h2 className="s-h2 break-words">{title}</h2>
      <p className="s-body-lg break-words whitespace-pre-line">{prompt}</p>
      {facts.length > 0 && <p className="s-muted">{facts.join('. ')}.</p>}
      {file && <OpenResource resource={file} about="The file for this exercise" />}
    </div>
  );
}
