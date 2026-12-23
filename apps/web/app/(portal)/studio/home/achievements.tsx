import type { Achievement } from '@studio/shared';
import {
  BookOpenCheck,
  Camera,
  FileCheck2,
  PenLine,
  RotateCcw,
  Sheet,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { dayInKigali } from '../../../../lib/courses.ts';
import { ACHIEVEMENT_TEXTS, type Engagement } from '../../../../lib/home.ts';

const ICONS: Record<Achievement, LucideIcon> = {
  first_500_words: PenLine,
  first_verified_outcome: Star,
  field_photographer: Camera,
  data_wrangler: Sheet,
  revision_champion: RotateCcw,
  course_complete: BookOpenCheck,
  first_publication: FileCheck2,
};

/** Small thanks for real work (FR-ENG-002). Only the student sees them. */
export function Achievements({ achievements }: { achievements: Engagement['achievements'] }) {
  const earned = achievements.filter(({ earnedAt }) => earnedAt !== null).length;
  return (
    <section aria-labelledby="achievements" className="flex flex-col gap-3 px-5 md:px-0">
      <div>
        <h2 id="achievements" className="s-h2">
          Your achievements
        </h2>
        <p className="s-muted">
          {earned} of {achievements.length} earned. Only you can see them.
        </p>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-2 gap-y-6">
        {achievements.map(({ code, earnedAt }) => {
          const Icon = ICONS[code];
          const { name, how } = ACHIEVEMENT_TEXTS[code];
          return (
            <li key={code} className="achievement" data-earned={earnedAt !== null || undefined}>
              <span className="coin">
                <Icon size={34} strokeWidth={2.5} aria-hidden />
              </span>
              <span className="mt-2 font-bold">{name}</span>
              <span className="s-small s-muted">
                {earnedAt === null ? how : `Earned on ${dayInKigali(earnedAt)}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
