'use client';

import { Heading, MainLink } from './form-parts.tsx';

/** For an emailed link that has run out, has been used, or was cut short. */
export function DeadLink({
  help,
  href = '/sign-in',
  action = 'Go to sign in',
}: {
  help: string;
  href?: string;
  action?: string;
}) {
  return (
    <>
      <Heading title="This link no longer works">
        It may have expired, or been used already. {help}
      </Heading>
      <MainLink href={href}>{action}</MainLink>
    </>
  );
}
