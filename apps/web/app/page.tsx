import type { Metadata } from 'next';
import { ArrowRight, CloudOff, Lock, MailOpen } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { GoOn } from './go-on.tsx';
import { InstallApp } from '../components/install-app.tsx';
import { WelcomeLogo } from '../components/logo.tsx';
import { Picture } from '../components/picture.tsx';
import { ThemeSwitch } from '../components/theme-switch.tsx';

export const metadata: Metadata = {
  title: { absolute: 'RCIL Learning Studio' },
  description:
    'Where RCIL students learn research by doing it: write, collect evidence in the field, and publish.',
};

const COURSES = [
  ['RES 101', 'Research Methods & Applied Writing'],
  ['RES 202', 'Field Surveys & Data Methods'],
  ['RES 303', 'Quantitative Analysis & R Programming'],
  ['RES 404', 'Environmental Policy Briefs & Case Analysis'],
  ['RES 505', 'Qualitative Fieldwork & Research Ethics'],
  ['RES 606', 'Research Paper & Output Capstone'],
] as const;

const STEPS = [
  {
    picture: 'camera',
    title: 'Go out and look',
    text: 'Take photos and count, measure and ask. What you bring back becomes your evidence.',
  },
  {
    picture: 'drafts',
    title: 'Write it up',
    text: 'Your workbook leads you section by section, and saves while you type.',
  },
  {
    picture: 'publishing',
    title: 'Get it checked, then share it',
    text: 'RCIL staff answer you and check your evidence. A finished paper gets a page of its own.',
  },
] as const;

const GOOD_TO_KNOW = [
  {
    icon: CloudOff,
    title: 'Works without internet',
    text: 'Write in the field. Your words are kept on your phone and saved when you are back online.',
  },
  {
    icon: Lock,
    title: 'Your work stays yours',
    text: 'Drafts are for you and your teachers. Nothing is published before you agree.',
  },
  {
    icon: MailOpen,
    title: 'By invitation',
    text: 'RCIL invites its students and staff. Your link opens your account. Lost it? Ask your teacher.',
  },
] as const;

/** The home page of a made-up student, in each theme. */
const PICTURES = ['blue', 'dark', 'light'] as const;

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mx-auto w-full max-w-[1120px] px-5 py-14 md:py-20">
      <h2 id={id} className="landing-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The first page, for everybody. Who is signed in goes straight on to the studio. */
export default function Page() {
  return (
    <div className="flex min-h-dvh flex-col">
      <GoOn />
      <header className="bg-sky relative overflow-hidden">
        <svg aria-hidden className="absolute inset-x-0 bottom-0 h-[260px] w-full md:h-[340px]">
          <use href="/scene.svg#river" />
        </svg>
        <div className="relative mx-auto flex min-h-[600px] max-w-[1120px] flex-col px-5 pt-5 pb-56 md:min-h-[680px] md:pb-72">
          <div className="flex items-start justify-between gap-3">
            <WelcomeLogo />
            <ThemeSwitch />
          </div>
          <div className="flex max-w-[620px] flex-col items-start gap-6 pt-12 md:pt-24">
            <p className="s-h2">Learning Studio</p>
            <h1 className="landing-h1">Learn research by doing it.</h1>
            <p className="s-body-lg max-w-[520px]">
              From your first question to a published paper, with RCIL beside you at every step.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/sign-in" className="s-btn s-btn--primary">
                Sign in
                <ArrowRight size={20} aria-hidden />
              </Link>
              <InstallApp />
            </div>
          </div>
        </div>
        <div aria-hidden className="landing-phone">
          {PICTURES.map((theme) => (
            // Only the one for the theme is loaded, since the others are not shown.
            <img
              key={theme}
              src={`/landing/home-${theme}.webp`}
              alt=""
              width={624}
              height={1280}
              loading="lazy"
              className={`landing-phone__${theme}`}
            />
          ))}
        </div>
      </header>
      <main className="flex-1">
        <Part id="how" title="How it works">
          <ol className="grid gap-10 pt-8 md:grid-cols-3">
            {STEPS.map(({ picture, title, text }, index) => (
              <li key={title} className="flex flex-col gap-3">
                <Picture name={picture} size={88} />
                <h3 className="s-h3">
                  {index + 1}. {title}
                </h3>
                <p className="s-muted">{text}</p>
              </li>
            ))}
          </ol>
        </Part>
        <div className="bg-(--bg-deep)">
          <Part id="courses" title="Six courses, one journey">
            <ol className="landing-courses">
              {COURSES.map(([code, title]) => (
                <li key={code}>
                  <span className="landing-course">
                    <Picture name={`course-${code.slice(-3)}`} size={72} />
                  </span>
                  <span className="s-small s-muted">{code}</span>
                  <span className="font-bold">{title}</span>
                </li>
              ))}
            </ol>
          </Part>
        </div>
        <Part id="know" title="Good to know">
          <ul className="grid gap-8 pt-8 md:grid-cols-3">
            {GOOD_TO_KNOW.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <Icon
                  size={28}
                  strokeWidth={1.75}
                  aria-hidden
                  className="mt-0.5 shrink-0 text-(--link)"
                />
                <div className="flex flex-col gap-1">
                  <h3 className="s-h3">{title}</h3>
                  <p className="s-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Part>
      </main>
      <footer className="border-line border-t">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-6 px-5 py-10">
          <WelcomeLogo />
          <nav aria-label="More" className="flex flex-wrap gap-2">
            <Link href="/policies" className="s-btn s-btn--ghost">
              Our policies
            </Link>
            <Link href="/sign-in" className="s-btn s-btn--ghost">
              Sign in
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
