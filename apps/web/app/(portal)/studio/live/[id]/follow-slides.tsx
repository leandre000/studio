import { Button } from '@studio/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Slide } from '../../../../../components/pdf-viewer.tsx';
import type { LiveView } from '../../../../../lib/live.ts';

/** The slide the host is on, or one of their own choice (FR-LIV-007). */
export function FollowSlides({ host }: { host: NonNullable<LiveView['slides']> }) {
  const [pages, setPages] = useState(1);
  /** Of this file. With another one, everybody is back with the host. */
  const [own, setOwn] = useState<{ id: string; page: number }>();
  const mine = own?.id === host.id ? own.page : undefined;
  const page = mine ?? host.page;
  const go = (to: number) => {
    setOwn({ id: host.id, page: to });
  };
  return (
    <section aria-labelledby="slides" className="flex flex-col gap-3">
      <h2 id="slides" className="s-h3 break-words">
        {host.title}
      </h2>
      <Slide id={host.id} number={page} onPages={setPages} />
      <p role="status" className="s-small s-muted">
        Slide {page} of {pages}.{' '}
        {mine === undefined ? 'You follow your host.' : `Your host is on slide ${host.page}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {mine === undefined ? (
          <Button
            onClick={() => {
              go(host.page);
            }}
          >
            Browse on my own
          </Button>
        ) : (
          <>
            <Button
              icon={<ChevronLeft size={20} strokeWidth={1.75} aria-hidden />}
              {...(page === 1 && { disabledReason: 'This is the first slide' })}
              onClick={() => {
                go(page - 1);
              }}
            >
              Previous slide
            </Button>
            <Button
              icon={<ChevronRight size={20} strokeWidth={1.75} aria-hidden />}
              {...(page >= pages && { disabledReason: 'This is the last slide' })}
              onClick={() => {
                go(page + 1);
              }}
            >
              Next slide
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setOwn(undefined);
              }}
            >
              Back to the host’s slide
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
