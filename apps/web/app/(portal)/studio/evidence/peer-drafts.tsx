import { Users } from 'lucide-react';
import { LaterLink } from '../../../../components/later-link.tsx';
import { useLoaded } from '../../../../lib/hooks.ts';
import { getPeerDrafts } from '../../../../lib/peers.ts';

/** What classmates ask an opinion on. Shows nothing while there is nothing (FR-FDB-005). */
export function PeerDrafts() {
  const { data } = useLoaded(getPeerDrafts, '');
  if (!data || data.drafts.length === 0) return null;
  return (
    <section aria-label="Drafts from classmates" className="flex flex-col gap-4">
      <div>
        <h2 className="s-h2">Help a classmate</h2>
        <p className="s-muted">These drafts are open for feedback. A few kind words go far.</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {data.drafts.map(({ id, title, courseCode, student, answered }) => (
          <li key={id}>
            <LaterLink
              href={`/studio/evidence/${id}`}
              className="thread-link text-text no-underline"
            >
              <Users size={24} strokeWidth={1.75} aria-hidden className="shrink-0" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-bold break-words">{title}</span>
                <span className="s-small s-muted break-words">
                  {student}, {courseCode}
                  {answered && '. You gave feedback'}
                </span>
              </span>
            </LaterLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
