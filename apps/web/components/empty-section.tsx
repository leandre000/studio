import type { ReactNode } from 'react';
import type { Section } from '../lib/portals.ts';

/** A page that has nothing in it yet, over the landscape. */
export function EmptySection({ section, children }: { section: Section; children?: ReactNode }) {
  const [title, text] = section.empty;
  return (
    <>
      <header className="border-line border-b px-5 py-4 md:px-7">
        <h1 className="text-2xl leading-8 font-extrabold">{section.label}</h1>
      </header>
      <div className="bg-sky relative flex min-h-[70dvh] flex-1 justify-center overflow-hidden px-6 pt-20 pb-60">
        <svg aria-hidden className="absolute inset-x-0 bottom-0 h-[300px] w-full">
          <use href="/scene.svg#river" />
        </svg>
        <div className="relative flex max-w-[640px] flex-col items-center gap-3 text-center">
          <h2 className="s-h1">{title}</h2>
          <p className="s-body-lg">{text}</p>
          {children && <div className="w-full pt-6">{children}</div>}
        </div>
      </div>
    </>
  );
}
