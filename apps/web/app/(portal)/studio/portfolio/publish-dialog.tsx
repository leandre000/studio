import type { PaperVisibility } from '@studio/shared';
import { Button, Checkbox, Dialog } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import { publishPaper, type MyPaper } from '../../../../lib/publishing.ts';

const READERS: Record<PaperVisibility, { label: string; hint: string }> = {
  private: { label: 'Only me', hint: 'Nothing is public. You can decide another day.' },
  link: { label: 'People with the link', hint: 'You choose who gets it.' },
  portfolio: {
    label: 'Everyone who sees my portfolio',
    hint: 'It also gets a link of its own, and the funders of RCIL can read it.',
  },
};

/** The author alone decides, and nothing is chosen for them (FR-PUB-004, NFR-CMP-003). */
export function PublishDialog({
  paper,
  onPublished,
  onClose,
}: {
  paper: MyPaper;
  onPublished: (path: string | null) => void;
  onClose: () => void;
}) {
  const [visibility, setVisibility] = useState(paper.visibility);
  const [keepAnonymisedCopy, setKeep] = useState(paper.keepAnonymisedCopy);
  const { pending, error, run } = useAction(async () => {
    const { path } = await publishPaper(paper.id, { visibility, keepAnonymisedCopy });
    onPublished(path);
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Who can read your paper?"
      description="It’s your work, so it’s your call. You can take it back at any time."
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            {visibility === 'private' ? 'Keep it to myself' : 'Publish my paper'}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Decide later
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Who can read it</legend>
        {(Object.keys(READERS) as PaperVisibility[]).map((value) => (
          <label key={value} className="option">
            <input
              type="radio"
              name="readers"
              value={value}
              checked={visibility === value}
              onChange={() => {
                setVisibility(value);
              }}
            />
            <span className="min-w-0 flex-1">
              {READERS[value].label}
              <span className="s-small s-muted block">{READERS[value].hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {visibility !== 'private' && (
        <Checkbox
          label="Keep an anonymous copy online if I ever delete my account"
          hint="Your name would become “Former RCIL trainee”. Leave this empty and the paper is deleted too."
          checked={keepAnonymisedCopy}
          onCheckedChange={setKeep}
        />
      )}
      <FormError>{error?.message}</FormError>
    </Dialog>
  );
}
