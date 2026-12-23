import { GuideOrb } from '@studio/ui';
import type { ReactNode } from 'react';
import { NewsBell } from '../../../../components/news.tsx';
import { Scene } from '../../../../components/scene.tsx';

/** The landscape at the top of Home, with what the guide says in it. */
export function Hero({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-sky relative overflow-hidden px-5 pt-10 pb-48 md:min-h-[480px] md:rounded-[28px] md:px-9 md:pt-8">
      <Scene className="absolute inset-x-0 bottom-0 h-[220px] w-full" />
      <div className="relative flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <h1 className="s-display min-w-0 flex-1" lang="rw">
            {title}
          </h1>
          <NewsBell />
        </div>
        <div className="flex max-w-[800px] items-start gap-4">
          <span className="mt-3 hidden sm:block">
            <GuideOrb />
          </span>
          <div className="bubble flex min-w-0 flex-1 flex-col items-start gap-2">{children}</div>
        </div>
      </div>
    </section>
  );
}
