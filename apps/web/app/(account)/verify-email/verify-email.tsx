'use client';

import { useState } from 'react';
import { DeadLink } from '../../../components/dead-link.tsx';
import { FormError, Heading, MainAction, MainLink } from '../../../components/form-parts.tsx';
import { callApi } from '../../../lib/api.ts';
import { useAction, useLinkToken } from '../../../lib/hooks.ts';

/** Asks for a tap, because some mail systems open every link in a message by themselves. */
export function VerifyEmail() {
  const token = useLinkToken();
  const [isConfirmed, setIsConfirmed] = useState(false);
  const { pending, error, run } = useAction(async () => {
    await callApi('POST', '/auth/email/verify', { token });
    setIsConfirmed(true);
  });
  if (token === '' || error?.code === 'NOT_FOUND' || error?.field('token')) {
    return <DeadLink help="Sign in and ask for the change again." />;
  }
  if (isConfirmed) {
    return (
      <>
        <Heading title="Your new email is confirmed">Use it the next time you sign in.</Heading>
        <MainLink href="/">Open the studio</MainLink>
      </>
    );
  }
  return (
    <>
      <Heading title="Confirm your new email">
        After this you will sign in with the address this link was sent to.
      </Heading>
      <FormError>{error?.message}</FormError>
      <MainAction onClick={run} loading={pending} loadingLabel="Confirming...">
        Confirm this address
      </MainAction>
    </>
  );
}
