'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getSession, nextPage } from '../lib/session.ts';

/** Takes people who are signed in on to their portal, or to what they still have to do. */
export function GoOn() {
  const router = useRouter();
  useEffect(() => {
    let isHere = true;
    getSession()
      .then((session) => {
        if (session && isHere) router.replace(nextPage(session));
      })
      // The page is of use without the API too.
      .catch(() => undefined);
    return () => {
      isHere = false;
    };
  }, [router]);
  return null;
}
