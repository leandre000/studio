'use client';

import { Waking } from '../components/waking.tsx';
import { useSessionHere } from '../lib/hooks.ts';

/** Sends everyone on: to sign in, to finish signing in, or to their portal. */
export function Home() {
  const { error } = useSessionHere();
  return (
    <main className="mx-auto max-w-[480px] px-5 py-14">
      <Waking error={error} />
    </main>
  );
}
