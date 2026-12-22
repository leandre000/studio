'use client';

import { GuideOrb } from '@studio/ui';
import Link from 'next/link';
import { usePortalSession } from '../../../components/portal-session.tsx';
import { Picture } from '../../../components/picture.tsx';

const FIRST_CARDS = [
  {
    href: '/studio/evidence',
    picture: 'camera',
    title: 'Evidence Board',
    text: 'Nothing here yet. Your first photo from the field belongs here.',
  },
  {
    href: '/studio/feedback',
    picture: 'drafts',
    title: 'Feedback',
    text: 'Your reviewers will write to you here once you share something.',
  },
  {
    href: '/studio/portfolio',
    picture: 'publishing',
    title: 'Portfolio',
    text: 'Your finished papers will live here once they are approved.',
  },
] as const;

/** The first day, before there is a course. Courses arrive with the workbook in Phase 1. */
export function StudentHome() {
  const { session } = usePortalSession();
  return (
    <div className="flex flex-col gap-8 pb-12 md:p-4 md:pl-6">
      <section className="bg-sky relative overflow-hidden px-5 pt-10 pb-48 md:min-h-[480px] md:rounded-[28px] md:px-9 md:pt-8">
        <svg aria-hidden className="absolute inset-x-0 bottom-0 h-[220px] w-full">
          <use href="/scene.svg#river" />
        </svg>
        <div className="relative flex flex-col gap-6">
          <h1 className="s-display" lang="rw">
            Murakaza neza, {session.user.fullName}
          </h1>
          <div className="flex max-w-[680px] items-start gap-4">
            <span className="mt-3">
              <GuideOrb />
            </span>
            <div className="bubble flex flex-1 flex-col gap-2">
              <h2 className="text-2xl leading-8 font-bold">Six courses, one research journey</h2>
              <p>Your first course appears here once you have joined a cohort.</p>
            </div>
          </div>
        </div>
      </section>
      <div className="grid gap-6 px-5 md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))] md:px-0">
        {FIRST_CARDS.map(({ href, picture, title, text }) => (
          <Link
            key={href}
            href={href}
            className="s-card s-card--lifted text-text flex flex-col items-start gap-2 p-6 no-underline"
          >
            <Picture name={picture} />
            <h2 className="s-h3">{title}</h2>
            <p>{text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
