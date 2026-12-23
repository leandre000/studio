import {
  CircleCheck,
  Clock,
  MessageCircle,
  Pencil,
  RotateCcw,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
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

const HEALTHS = {
  on_track: { label: 'On Track', icon: CircleCheck, look: 'verified' },
  needs_conversation: { label: 'Needs Conversation', icon: MessageCircle, look: 'under_review' },
  at_risk: { label: 'At Risk', icon: TriangleAlert, look: 'revision_needed' },
} as const satisfies Record<string, { label: string; icon: LucideIcon; look: WorkStatus }>;

export type HealthStatus = keyof typeof HEALTHS;

/** How a student is doing. For staff only. */
export function HealthBadge({ health }: { health: HealthStatus }) {
  const { label, icon: Icon, look } = HEALTHS[health];
  return (
    <span className={`s-badge s-badge--${look}`}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      {label}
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
