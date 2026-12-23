import { Picture } from '../../../../components/picture.tsx';
import { Hero } from './hero.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';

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

/** Before there is a course. */
export function FirstDay({ fullName }: { fullName: string }) {
  return (
    <div className="flex flex-col gap-8 pb-12 md:p-4 md:pl-6">
      <Hero title={`Murakaza neza, ${fullName}`}>
        <h2 className="text-2xl leading-8 font-bold">Six courses, one research journey</h2>
        <p>Your first course appears here once you have joined a cohort.</p>
      </Hero>
      <div className="grid gap-6 px-5 md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))] md:px-0">
        {FIRST_CARDS.map(({ href, picture, title, text }) => (
          <LaterLink
            key={href}
            href={href}
            className="s-card s-card--lifted text-text flex flex-col items-start gap-2 p-6 no-underline"
          >
            <Picture name={picture} />
            <h2 className="s-h3">{title}</h2>
            <p>{text}</p>
          </LaterLink>
        ))}
      </div>
    </div>
  );
}
