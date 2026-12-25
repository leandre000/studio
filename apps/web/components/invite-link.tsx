'use client';

import { usePortalSession } from './portal-session.tsx';
import { LaterLink } from './later-link.tsx';

/** What to do about an empty page, for those who can. */
export function InviteLink() {
  if (!usePortalSession().session.roles.includes('admin')) return null;
  return (
    <LaterLink href="/admin/users" className="s-btn s-btn--primary">
      Add people and cohorts
    </LaterLink>
  );
}
