'use client';

import { Button } from '@studio/ui';
import { useRouter } from 'next/navigation';
import { FormError, Heading } from '../components/form-parts.tsx';
import { Logo } from '../components/logo.tsx';
import { Waking } from '../components/waking.tsx';
import { callApi } from '../lib/api.ts';
import { useAction, useSessionHere } from '../lib/hooks.ts';

/** Stands in until the student and staff portals exist (step 13). */
export function Home() {
  const { session, error: sessionError } = useSessionHere();
  const router = useRouter();
  const signOut = useAction(async () => {
    await callApi('POST', '/auth/logout');
    router.replace('/sign-in');
  });
  return (
    <main className="mx-auto flex max-w-[480px] flex-col gap-8 px-5 py-14">
      <Logo />
      {session ? (
        <>
          <Heading title={`Hello, ${session.user.fullName}`}>
            You are signed in. Your studio opens here soon.
          </Heading>
          <FormError>{signOut.error?.message}</FormError>
          <Button onClick={signOut.run} loading={signOut.pending} loadingLabel="Signing out...">
            Sign out
          </Button>
        </>
      ) : (
        <Waking error={sessionError} />
      )}
    </main>
  );
}
