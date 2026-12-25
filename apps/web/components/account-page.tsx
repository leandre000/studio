import Link from 'next/link';
import type { ReactNode } from 'react';
import { WelcomeLogo } from './logo.tsx';
import { ThemeSwitch } from './theme-switch.tsx';

/** The landscape beside the form on a wide screen, above it on a phone. */
export function AccountPage({
  headline = 'Your field notes become real research.',
  line = 'Write, collect evidence and get it verified, from the wetland to the finished paper.',
  children,
}: {
  headline?: string;
  line?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <header className="bg-sky relative h-[220px] shrink-0 overflow-hidden lg:h-auto lg:flex-[56]">
        <svg aria-hidden className="absolute inset-0 size-full lg:hidden">
          <use href="/scene.svg#phone" />
        </svg>
        <svg aria-hidden className="absolute inset-0 hidden size-full lg:block">
          <use href="/scene.svg#wide" />
        </svg>
        <div className="relative flex flex-col gap-16 px-5 py-8 lg:px-14 lg:py-10">
          <div className="flex items-start justify-between gap-3">
            <Link href="/" className="flex min-w-0 flex-1">
              <WelcomeLogo />
            </Link>
            <ThemeSwitch />
          </div>
          <div className="hidden max-w-[560px] flex-col gap-4 lg:flex">
            <p className="s-h3">Learning Studio</p>
            <p className="s-display">{headline}</p>
            <p className="s-body-lg max-w-[440px]">{line}</p>
          </div>
        </div>
      </header>
      <main className="flex flex-1 justify-center px-5 py-7 lg:flex-[44] lg:items-center lg:px-8 lg:py-14">
        <div className="flex w-full max-w-[408px] flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}
