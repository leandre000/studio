import type { CourseCode } from '@studio/shared';
import { Button, Dialog } from '@studio/ui';
import { FormError, GhostLink } from '../../../../../components/form-parts.tsx';
import { captionOf, getBoard, type Evidence } from '../../../../../lib/evidence.ts';
import { useLoaded } from '../../../../../lib/hooks.ts';

/** Puts something from the Evidence Board into the text (FR-WBK-007). */
export function EvidenceDialog({
  course,
  onChoose,
  onClose,
}: {
  course: CourseCode;
  onChoose: (evidence: Evidence) => void;
  onClose: () => void;
}) {
  const { data, error } = useLoaded(getBoard, '');
  const usable = data?.artifacts.filter(
    ({ courseCode, current }) => courseCode === course && current.state === 'ready',
  );
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Add evidence"
      description="A photo is shown in your text. Any other file becomes a card."
      actions={<GhostLink href="/studio/evidence">Open my Evidence Board</GhostLink>}
    >
      <FormError>{error?.message}</FormError>
      {!usable && !error && <p role="status">Looking at your board</p>}
      {usable?.length === 0 && (
        <p>Nothing here yet for this course. Add a file to your Evidence Board first.</p>
      )}
      <ul className="flex flex-col gap-2">
        {usable?.map((evidence) => (
          <li key={evidence.id} className="border-line flex items-center gap-3 border-b py-2">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{evidence.title}</p>
              <p className="s-small s-muted">{captionOf(evidence)}</p>
            </div>
            <Button
              onClick={() => {
                onChoose(evidence);
              }}
            >
              Add<span className="sr-only"> {evidence.title}</span>
            </Button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
