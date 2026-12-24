import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '../../../components/logo.tsx';
import { Picture } from '../../../components/picture.tsx';
import { ThemeSwitch } from '../../../components/theme-switch.tsx';
import { AcceptPrivacy } from './accept-privacy.tsx';

export const metadata: Metadata = { title: 'Your work stays yours' };

// The text of the approved screen. When it changes, change PRIVACY_NOTICE_VERSION too.
const PROMISES = [
  {
    picture: 'drafts',
    title: 'Who sees your drafts',
    text: 'You, and the RCIL staff who teach or review your cohort. Other students do not.',
  },
  {
    picture: 'location',
    title: 'Where your photos were taken',
    text: 'Location is removed from photos unless you choose to keep it.',
  },
  {
    picture: 'publishing',
    title: 'Publishing',
    text: 'Nothing becomes public until staff approve it and you agree. You can take it back at any time.',
  },
  {
    picture: 'copy',
    title: 'Your copy',
    text: 'Ask for a full export of your work, or have it erased, whenever you like.',
  },
  {
    picture: 'shield',
    title: 'Where it is kept',
    text: 'On servers in Germany, not in Rwanda. By accepting, you agree to that.',
  },
] as const;

export default function Page() {
  return (
    <div className="bg-sky relative min-h-dvh overflow-hidden">
      <svg aria-hidden className="absolute inset-x-0 bottom-0 h-[300px] w-full">
        <use href="/scene.svg#river" />
      </svg>
      <main className="relative mx-auto flex max-w-[1080px] flex-wrap gap-x-18 gap-y-10 px-5 py-8 lg:px-6 lg:py-14">
        <div className="flex flex-[1_1_320px] flex-col gap-8">
          <div className="flex items-center justify-between gap-3">
            <Logo />
            <ThemeSwitch />
          </div>
          <h1 className="s-display">Your work stays yours</h1>
          <p className="s-body-lg">
            Before you start, here is what the studio keeps, who sees it, and what you control.
          </p>
        </div>
        <div className="privacy-card flex-[1_1_480px] px-5 pt-3 pb-8 lg:px-8">
          <ul>
            {PROMISES.map(({ picture, title, text }) => (
              <li key={title} className="border-line flex gap-5 border-t py-6 first:border-t-0">
                <Picture name={picture} size={64} />
                <div className="flex flex-col gap-1">
                  <h2 className="s-h3">{title}</h2>
                  <p className="s-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="border-line border-t pt-5">
            <Link href="/policies" target="_blank" className="s-btn s-btn--ghost">
              Read our policies
            </Link>
          </p>
          <AcceptPrivacy />
        </div>
      </main>
    </div>
  );
}
