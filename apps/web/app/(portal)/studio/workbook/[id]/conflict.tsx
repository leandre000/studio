'use client';

import { Button, Dialog } from '@studio/ui';
import { ReadOnly } from './editor.tsx';

function Side({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex min-w-0 flex-1 basis-[240px] flex-col gap-2" aria-label={title}>
      <h3 className="font-bold">{title}</h3>
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the keyboard has to scroll it
        tabIndex={0}
        role="group"
        aria-label={`Text: ${title}`}
        className="border-line max-h-[40dvh] overflow-y-auto rounded-2xl border p-4"
      >
        <ReadOnly key={text} label={title} text={text} />
      </div>
    </section>
  );
}

/** The same section was written in two places. Neither text is ever thrown away. */
export function Conflict({
  mine,
  theirs,
  onChoose,
}: {
  mine: string;
  theirs: string;
  onChoose: (whose: 'mine' | 'theirs') => void;
}) {
  return (
    <Dialog
      open
      title="Which text should stay?"
      description="This section was also changed on another device. The one you do not choose stays under Earlier versions."
      actions={
        <>
          <Button
            variant="primary"
            onClick={() => {
              onChoose('mine');
            }}
          >
            Keep the text from here
          </Button>
          <Button
            onClick={() => {
              onChoose('theirs');
            }}
          >
            Use the other text
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap gap-4">
        <Side title="From this device" text={mine} />
        <Side title="From the other device" text={theirs} />
      </div>
    </Dialog>
  );
}
