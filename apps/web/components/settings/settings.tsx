'use client';

import { Appearance } from './appearance.tsx';
import { usePortalSession } from '../portal-session.tsx';
import { can } from '@studio/shared';
import { GlassCard } from '@studio/ui';
import { NOT_IN_PHONE_BAR } from '../../lib/portals.ts';
import { LaterLink } from '../later-link.tsx';
import { Devices } from './devices.tsx';
import { EmailChoices } from './email-choices.tsx';
import { InstallApp, useIsInstalled } from '../install-app.tsx';
import { Profile } from './profile.tsx';

export function Settings() {
  const { roles } = usePortalSession().session;
  const isStaff = can(roles, 'learning.use');
  return (
    <div className="flex max-w-[1200px] flex-col gap-8 px-5 py-10 md:px-12">
      <h1 className="s-h1">You</h1>
      {!isStaff && roles.includes('student') && (
        <nav aria-label="More" className="flex flex-col md:hidden">
          {NOT_IN_PHONE_BAR.map(({ href, label, icon: Icon }) => (
            <LaterLink key={href} href={href} className="thread-link text-text no-underline">
              <Icon size={24} strokeWidth={1.75} aria-hidden />
              {label}
            </LaterLink>
          ))}
        </nav>
      )}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-6">
          <Profile />
          <InstallCard />
          <a href="/policies" target="_blank" className="s-btn s-btn--ghost justify-self-start">
            Read our policies
          </a>
        </div>
        <div className="grid grid-cols-1 gap-6">
          <Appearance />
          {(isStaff || roles.includes('student')) && <EmailChoices isStaff={isStaff} />}
          <Devices />
        </div>
      </div>
    </div>
  );
}

function InstallCard() {
  if (useIsInstalled()) return null;
  return (
    <GlassCard as="section" aria-labelledby="app" className="flex flex-col gap-4 p-5 sm:p-7">
      <h2 id="app" className="s-h2">
        The studio as an app
      </h2>
      <p>
        On your phone or computer, in a window of its own, with its own icon. It takes hardly any
        room.
      </p>
      <InstallApp />
    </GlassCard>
  );
}
