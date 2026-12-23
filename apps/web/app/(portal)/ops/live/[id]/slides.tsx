import { opensHere } from '@studio/shared';
import { Button, Select } from '@studio/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Slide } from '../../../../../components/pdf-viewer.tsx';
import { useChange } from '../../../../../components/use-change.ts';
import { showOnScreen, type LiveConsole } from '../../../../../lib/live.ts';

/** The slides of the host. In presentation mode, students follow them (FR-LIV-007). */
export function Slides({ data, onChanged }: { data: LiveConsole; onChanged: () => void }) {
  const { session, screen, slides } = data;
  const [pages, setPages] = useState<number>();
  const [wanted, setWanted] = useState({ id: slides?.id ?? '', page: slides?.page ?? 1 });
  const { pending, run } = useChange(onChanged);
  const files = data.files.filter(({ fileType }) => opensHere(fileType));
  if (files.length === 0) return null;
  const isShown = screen === 'slides';
  const show = (resourceId: string, page: number) => {
    run(() => showOnScreen(session.id, { show: 'slides', resourceId, page }));
  };
  const move = (id: string, page: number) => {
    setWanted({ id, page });
    // What is on the class screen follows. Otherwise the host looks first.
    if (isShown) show(id, page);
  };
  const { id, page } = wanted;
  return (
    <section className="s-card s-card--flat flex flex-col gap-4 p-5">
      <h2 className="s-h3">Slides</h2>
      <Select
        label="File"
        value={id}
        options={files.map((file) => ({ value: file.id, label: file.title }))}
        onValueChange={(chosen) => {
          setPages(undefined);
          move(chosen, 1);
        }}
      />
      {id && (
        <>
          <Slide id={id} number={page} onPages={setPages} />
          <p role="status" className="s-small s-muted">
            Slide {page}
            {pages && ` of ${pages}`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<ChevronLeft size={20} strokeWidth={1.75} aria-hidden />}
              {...(page === 1 && { disabledReason: 'This is the first slide' })}
              onClick={() => {
                move(id, page - 1);
              }}
            >
              Previous slide
            </Button>
            <Button
              icon={<ChevronRight size={20} strokeWidth={1.75} aria-hidden />}
              {...(page === pages && { disabledReason: 'This is the last slide' })}
              onClick={() => {
                move(id, page + 1);
              }}
            >
              Next slide
            </Button>
            {!isShown && (
              <Button
                loading={pending}
                onClick={() => {
                  show(id, page);
                }}
              >
                Show the slides
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
