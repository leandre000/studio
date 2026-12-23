'use client';

import { IconButton } from '@studio/ui';
import { Radio, X } from 'lucide-react';
import { useState } from 'react';
import { usePolled } from '../lib/hooks.ts';
import { getLiveSessions } from '../lib/live.ts';
import { MainLink } from './form-parts.tsx';

const LOOK_AGAIN_MS = 60_000;
const pace = () => LOOK_AGAIN_MS;

/** Says that a class has started, on every page of a student (FR-LIV-002). */
export function LiveBar() {
  const { data } = usePolled(getLiveSessions, '', pace);
  const [notNow, setNotNow] = useState<string>();
  const live = data?.sessions.find(({ status }) => status === 'live');
  if (!live || live.id === notNow) return null;
  return (
    <section aria-label="Live now" className="live-bar">
      <Radio size={24} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--link)" />
      <p className="min-w-0 flex-1 font-bold break-words" role="status">
        {live.title} is live
      </p>
      <MainLink href={`/studio/live/${live.id}`}>Join</MainLink>
      <IconButton
        label="Not now"
        onClick={() => {
          setNotNow(live.id);
        }}
      >
        <X size={20} strokeWidth={1.75} aria-hidden />
      </IconButton>
    </section>
  );
}
