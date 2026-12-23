import { Radio } from 'lucide-react';
import { LaterLink } from '../../../../components/later-link.tsx';
import { usePolled } from '../../../../lib/hooks.ts';
import { getLiveSessions, whenInKigali, type LiveSession } from '../../../../lib/live.ts';

const LOOK_AGAIN_MS = 30_000;
const pace = () => LOOK_AGAIN_MS;
const isAhead = ({ classOf, status }: LiveSession) =>
  classOf === null && (status === 'live' || status === 'scheduled');

/** Live sessions for staff, once one is planned (FR-SLS-009). */
export function LiveTraining() {
  const { data } = usePolled(getLiveSessions, '', pace);
  const sessions = data?.sessions.filter(isAhead).toReversed() ?? [];
  if (sessions.length === 0) return null;
  return (
    <section aria-labelledby="training" className="flex flex-col gap-3">
      <h2 id="training" className="s-h3">
        Live training
      </h2>
      <ul className="flex flex-col gap-3">
        {sessions.map(({ id, title, hostName, status, startsAt, canRun }) => (
          <li
            key={id}
            className="s-card s-card--flat flex flex-wrap items-center gap-x-5 gap-y-3 p-5"
          >
            <div className="min-w-0 flex-[1_1_240px]">
              <p className="font-bold break-words">{title}</p>
              <p className="s-muted flex items-center gap-2">
                {status === 'live' && (
                  <Radio size={18} strokeWidth={1.75} aria-hidden className="text-(--link)" />
                )}
                {status === 'live' ? 'Live now' : whenInKigali(startsAt)}, with {hostName}
              </p>
            </div>
            <LaterLink
              href={canRun ? `/ops/live/${id}` : `/ops/learn/live/${id}`}
              aria-label={`${canRun ? 'Open the host console' : status === 'live' ? 'Join' : 'Open'}: ${title}`}
              className="s-btn s-btn--secondary"
            >
              {canRun ? 'Open the host console' : status === 'live' ? 'Join' : 'Open'}
            </LaterLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
