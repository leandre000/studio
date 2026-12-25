'use client';

import type { Role } from '@studio/shared';
import { Button } from '@studio/ui';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { LaterLink } from './later-link.tsx';
import { usePortalSession } from './portal-session.tsx';

interface Step {
  href: string;
  title: string;
  text: string;
}

const LEAD: readonly Step[] = [
  {
    href: '/ops/builder',
    title: 'Check your courses',
    text: 'Put in the real texts, then publish.',
  },
  {
    href: '/ops/resources',
    title: 'Add teaching files',
    text: 'Slides, a handout or data. Students find them with the module.',
  },
  { href: '/ops/cohorts', title: 'Meet your students', text: 'See who writes and who needs you.' },
];
const REVIEWER: readonly Step[] = [
  { href: '/ops/cohorts', title: 'Meet your students', text: 'See who writes and who needs you.' },
  {
    href: '/ops/queue',
    title: 'Open the queue',
    text: 'Work that waits for an answer, the oldest first.',
  },
  { href: '/ops/learn', title: 'Practise on made-up work', text: 'In the Learning Space.' },
];
const ADMIN: readonly Step[] = [
  {
    href: '/ops/builder',
    title: 'Write a course and publish it',
    text: 'Its modules, deadlines and what students show. They can join once it is published.',
  },
  {
    href: '/admin/users',
    title: 'Make a cohort',
    text: 'A class, such as the one that starts next month. Choose its staff.',
  },
  {
    href: '/admin/users',
    title: 'Invite staff and students',
    text: 'One by one, or a whole class from a list.',
  },
  {
    href: '/admin/settings',
    title: 'Look through the settings',
    text: 'Times to answer, limits, and the words of the emails.',
  },
];

const stepsFor = (roles: readonly Role[]) => {
  if (roles.includes('admin')) return ADMIN;
  return roles.includes('course_lead') ? LEAD : REVIEWER;
};

const keyOf = (userId: string) => `first-steps:${userId}`;
/** Private windows can refuse. Then it is there again on the next visit. */
const wasClosed = (userId: string) => {
  try {
    return localStorage.getItem(keyOf(userId)) !== null;
  } catch {
    return false;
  }
};
const rememberClosed = (userId: string) => {
  try {
    localStorage.setItem(keyOf(userId), 'closed');
  } catch {
    // Nothing is lost.
  }
};

/** Where to begin, until somebody has read it. */
export function FirstSteps() {
  const { roles, user } = usePortalSession().session;
  const [isClosed, setIsClosed] = useState(() => wasClosed(user.id));
  if (isClosed) return null;
  return (
    <section
      aria-labelledby="first-steps"
      className="s-card s-card--flat flex flex-col gap-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="first-steps" className="s-h3">
          Your first steps
        </h2>
        <Button
          variant="ghost"
          onClick={() => {
            rememberClosed(user.id);
            setIsClosed(true);
          }}
        >
          Hide this
        </Button>
      </div>
      <ol className="first-steps">
        {stepsFor(roles).map(({ href, title, text }, index) => (
          <li key={title}>
            <LaterLink href={href} className="first-step">
              <span aria-hidden className="first-step__number">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{title}</span>
                <span className="s-small s-muted block">{text}</span>
              </span>
              <ChevronRight size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />
            </LaterLink>
          </li>
        ))}
      </ol>
    </section>
  );
}
