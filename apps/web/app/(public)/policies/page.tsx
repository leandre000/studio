import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '../../../components/logo.tsx';
import { ThemeSwitch } from '../../../components/theme-switch.tsx';

export const metadata: Metadata = {
  title: 'Policies',
  description: 'What the RCIL Learning Studio keeps, who sees it, and how we treat each other.',
};

/**
 * Written for the pilot. When the first or the third one changes in a way that matters to people,
 * change PRIVACY_NOTICE_VERSION too, and everybody is asked again. docs/policies.md says where
 * each promise is kept in the code.
 */
const POLICIES = [
  {
    id: 'privacy',
    title: 'Privacy notice',
    parts: [
      [
        'What we keep',
        'Your name, email address, role, class and courses. What you write, your evidence, and the feedback on it. Which device signed in, when, and from which internet address. We do not keep your password, only a code that can check it.',
      ],
      [
        'Why',
        'To teach you, to check your work, and to keep the studio safe. We do not sell anything, show advertising, or let a computer decide about you.',
      ],
      [
        'Where',
        'On servers in Frankfurt, Germany, not in Rwanda. Neon keeps the database and the files, Vercel runs the website, and Resend or Brevo sends the emails. Encrypted copies are kept for 30 days in case something is lost. By accepting, you agree that your data is kept abroad.',
      ],
      [
        'Who sees it',
        'You, the staff of your class, and the administrators. Classmates see a draft only if you open it to them. Funders see totals and what was published, never drafts.',
      ],
      [
        'What you can ask for',
        'A copy of everything we hold about you, a correction, or that we erase it. Tell an RCIL administrator. We do it within 30 days, and copies made before then are gone 30 days later.',
      ],
    ],
  },
  {
    id: 'rules',
    title: 'Rules of use',
    parts: [
      [
        'One person, one account',
        'Do not share your password or your invitation. Sign out on a computer that others use.',
      ],
      [
        'Honest work',
        'Write in your own words, name your sources, and never change or invent data. If something went wrong in the field, write that. It is part of research.',
      ],
      [
        'Respect',
        'Feedback is about the work, not about the person. No insults, and nothing that hurts a group of people.',
      ],
      [
        'Keep it safe',
        'Do not try to open what is not yours. If you find a way to, tell us and nobody else.',
      ],
      [
        'Leave room for others',
        'A file can be up to 25 MB, and all your files together up to 100 MB, unless an administrator allows another size. Add what shows your work, and nothing else.',
      ],
      [
        'What a file may hold',
        'No programs, macros or scripts that start by themselves. The studio turns such files away.',
      ],
      [
        'If somebody breaks these rules',
        'Staff talk to them first. An administrator can turn an account off.',
      ],
    ],
  },
  {
    id: 'photos',
    title: 'Photos and people',
    parts: [
      [
        'Ask first',
        'Tell people who you are, what the photo is for, and who will see it. If they say no, do not take it. If they change their mind later, take it out.',
      ],
      [
        'Children',
        'Take no photo in which a child can be recognised, unless a parent or guardian has agreed.',
      ],
      [
        'Names',
        'Do not put names, phone numbers or health details of people into files or tables. Use a number for each person, and keep the list with names somewhere else.',
      ],
      [
        'Places',
        'We remove from photos where they were taken, unless you choose to keep it. Do not keep it for homes, or for places where rare plants or animals could be harmed.',
      ],
    ],
  },
  {
    id: 'keeping',
    title: 'How long we keep things',
    parts: [
      ['Your work', 'While your programme runs, and three years after it. Then it is erased.'],
      [
        'Earlier versions of your text',
        'Every one for 30 days, then one for each day. What you sent in is kept.',
      ],
      [
        'Published papers',
        'Until you take them back, or your account is erased. You can agree that a copy without your name stays.',
      ],
      [
        'Files you removed',
        '30 days, in case it was a mistake. Then the file is deleted. Its name stays in the history.',
      ],
      ['Your answers in live classes', 'Three years after the class has finished.'],
      ['Links, sent emails and old sign-ins', '30 days.'],
      ['Internet addresses and notifications', 'Twelve months.'],
      [
        'The record of who did what',
        'Seven years. It holds numbers in place of names, and nobody can change it.',
      ],
    ],
  },
  {
    id: 'incidents',
    title: 'When something goes wrong',
    parts: [
      [
        'You lost your phone, or somebody knows your password',
        'Choose a new password at once. That signs you out everywhere. If you cannot, tell an administrator.',
      ],
      [
        'You see something that you should not see',
        'Tell your teacher or an administrator on the same day. Do not copy it or pass it on.',
      ],
      [
        'What we do',
        'We stop the problem, find out whose data it concerns, tell those people in plain words what happened and what to do, and tell the office for data protection where the law asks for it.',
      ],
    ],
  },
] as const;

export default function Page() {
  return (
    <div className="mx-auto flex max-w-[1072px] flex-col gap-10 px-5 py-6 md:py-10">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="text-text flex min-h-12 items-center">
          <Logo />
        </Link>
        <ThemeSwitch />
      </header>
      <main className="flex flex-col gap-12">
        <div className="flex flex-col gap-4">
          <h1 className="s-display">Our policies</h1>
          <p className="s-body-lg max-w-[640px]">
            Five short ones, in plain words, for everybody who uses the studio during the pilot.
          </p>
          <nav aria-label="On this page" className="flex flex-wrap gap-2">
            {POLICIES.map(({ id, title }) => (
              <a key={id} href={`#${id}`} className="s-btn s-btn--secondary">
                {title}
              </a>
            ))}
          </nav>
        </div>
        {POLICIES.map(({ id, title, parts }) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6">
            <h2 id={`${id}-title`} className="s-h1 pb-4">
              {title}
            </h2>
            <dl className="policy">
              {parts.map(([name, text]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </main>
      <footer className="border-line border-t pt-6">
        <p className="s-small s-muted">Version for the pilot, 25 December 2026.</p>
      </footer>
    </div>
  );
}
