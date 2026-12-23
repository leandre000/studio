'use client';

import { Appearance } from './appearance.tsx';
import { usePortalSession } from '../portal-session.tsx';
import { can } from '@studio/shared';
import { Devices } from './devices.tsx';
import { EmailChoices } from './email-choices.tsx';
import { Profile } from './profile.tsx';

export function Settings() {
  const { roles } = usePortalSession().session;
  const isStaff = can(roles, 'learning.use');
  return (
    <div className="flex max-w-[1200px] flex-col gap-8 px-5 py-10 md:px-12">
      <h1 className="s-h1">You</h1>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Profile />
        <div className="grid grid-cols-1 gap-6">
          <Appearance />
          {(isStaff || roles.includes('student')) && <EmailChoices isStaff={isStaff} />}
          <Devices />
        </div>
      </div>
    </div>
  );
}
