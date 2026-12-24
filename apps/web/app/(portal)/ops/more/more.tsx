'use client';

import { UserRound } from 'lucide-react';
import { LaterLink } from '../../../../components/later-link.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { phoneBarOf, portalFor, settingsOf, visibleGroups } from '../../../../lib/portals.ts';

/** On a phone, everything that does not fit into the bar at the bottom. */
export function More() {
  const { roles, user } = usePortalSession().session;
  const portal = portalFor(roles);
  const inBar = phoneBarOf(portal, roles);
  const groups = visibleGroups(portal, roles)
    .map((group) => ({
      ...group,
      sections: group.sections.filter((section) => !inBar.includes(section)),
    }))
    .filter(({ sections }) => sections.length > 0);
  return (
    <div className="flex max-w-[1200px] flex-col gap-8 px-5 py-6 md:px-12 md:py-10">
      <h1 className="s-h1">More</h1>
      <nav aria-label="More" className="grid gap-8 md:grid-cols-2">
        {groups.map(({ title, sections }) => (
          <section key={title} aria-label={title} className="flex flex-col gap-2">
            <h2 className="s-h3">{title}</h2>
            {sections.map(({ href, label, caption, icon: Icon }) => (
              <LaterLink key={href} href={href} className="more-link">
                <Icon size={24} strokeWidth={1.75} aria-hidden />
                <span>
                  {label}
                  {caption && <span className="s-small text-muted block">{caption}</span>}
                </span>
              </LaterLink>
            ))}
          </section>
        ))}
        <section aria-label="You" className="flex flex-col gap-2">
          <h2 className="s-h3">You</h2>
          <LaterLink href={settingsOf(portal)} className="more-link">
            <UserRound size={24} strokeWidth={1.75} aria-hidden />
            <span>
              Your settings
              <span className="s-small text-muted block">{user.fullName}</span>
            </span>
          </LaterLink>
        </section>
      </nav>
    </div>
  );
}
