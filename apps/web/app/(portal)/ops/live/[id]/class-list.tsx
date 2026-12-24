import type { ExerciseProgress } from '@studio/shared';
import { CircleCheck, Clock, Eye, PencilLine, Projector, type LucideIcon } from 'lucide-react';
import { ProgressBar } from '../../../../../components/class-progress.tsx';
import { countOf } from '../../../../../lib/courses.ts';
import { PROGRESS_NAMES, type LiveConsole, type Participant } from '../../../../../lib/live.ts';

const ICONS: Record<ExerciseProgress, LucideIcon> = {
  not_started: Clock,
  writing: PencilLine,
  done: CircleCheck,
};

function Row({
  person,
  isShown,
  isLive,
}: {
  person: Participant;
  isShown: boolean;
  isLive: boolean;
}) {
  const { fullName, number, here, sharing, progress } = person;
  const Icon = progress && ICONS[progress];
  return (
    <li
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl px-3 py-2 data-shown:bg-(--disc)"
      data-shown={isShown || undefined}
    >
      <span className="flex-[1_1_160px]">
        <span className="font-bold">{fullName}</span>
        <span className="s-small s-muted block">
          Participant {number}
          {isLive && !here && ', away'}
        </span>
      </span>
      {isShown ? (
        <span className="s-badge">
          <Projector size={16} strokeWidth={1.75} aria-hidden />
          On screen
        </span>
      ) : (
        sharing && (
          <span className="s-small flex items-center gap-1.5 text-(--link)">
            <Eye size={16} strokeWidth={1.75} aria-hidden />
            Sharing
          </span>
        )
      )}
      {Icon && (
        <span className="s-small flex w-28 items-center gap-1.5">
          <Icon size={16} strokeWidth={1.75} aria-hidden />
          {PROGRESS_NAMES[progress]}
        </span>
      )}
    </li>
  );
}

/** Who is here, and how far they are. Never streaks or rings (FR-LIV-008). */
export function ClassList({ data }: { data: LiveConsole }) {
  const { session, participants, spotlightUserId, expected } = data;
  const progress = participants.flatMap((one) => one.progress ?? []);
  const isLive = session.status === 'live';
  return (
    <section className="s-card s-card--flat flex min-w-0 flex-col gap-4 p-5">
      <h2 className="s-h3">{session.classOf ? 'Class' : 'Who is here'}</h2>
      {progress.length > 0 && (
        <ProgressBar
          counts={{
            not_started: progress.filter((one) => one === 'not_started').length,
            writing: progress.filter((one) => one === 'writing').length,
            done: progress.filter((one) => one === 'done').length,
          }}
        />
      )}
      {participants.length === 0 ? (
        <p className="s-muted">
          {session.status === 'scheduled' || isLive
            ? `${expected === null ? 'All staff' : countOf(expected, 'student')} can join${isLive ? ' now' : ' once you start'}.`
            : 'Nobody joined.'}
        </p>
      ) : (
        <ul className="-mx-3 flex flex-col gap-1">
          {participants.map((person) => (
            <Row
              key={person.userId}
              person={person}
              isShown={person.userId === spotlightUserId}
              isLive={isLive}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
