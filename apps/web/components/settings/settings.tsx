'use client';

import { Appearance } from './appearance.tsx';
import { Devices } from './devices.tsx';
import { Profile } from './profile.tsx';

export function Settings() {
  return (
    <div className="flex max-w-[1200px] flex-col gap-8 px-5 py-10 md:px-12">
      <h1 className="s-h1">You</h1>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Profile />
        <div className="grid grid-cols-1 gap-6">
          <Appearance />
          <Devices />
        </div>
      </div>
    </div>
  );
}
