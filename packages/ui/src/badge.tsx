import { CircleCheck, Clock, Pencil, RotateCcw, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

const STATUSES = {
  draft: { label: 'Draft', icon: Pencil },
  under_review: { label: 'Under Review', icon: Clock },
  peer_reviewed: { label: 'Peer Reviewed', icon: Users },
  revision_needed: { label: 'Revision Needed', icon: RotateCcw },
  verified: { label: 'Verified', icon: CircleCheck },
} as const satisfies Record<string, { label: string; icon: LucideIcon }>;

export type WorkStatus = keyof typeof STATUSES;

export interface StatusBadgeProps {
  status: WorkStatus;
  /** Other words for the same status, such as "Needs a change". */
  children?: ReactNode;
}

/** The colour, icon and words of a status always go together (TDB 3.2). */
export function StatusBadge({ status, children }: StatusBadgeProps) {
  const { label, icon: Icon } = STATUSES[status];
  return (
    <span className={`s-badge s-badge--${status}`}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      {children ?? label}
    </span>
  );
}

/** A small neutral label. Colours are kept for statuses, so this has none. */
export function Badge({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="s-badge">
      {icon}
      {children}
    </span>
  );
}
