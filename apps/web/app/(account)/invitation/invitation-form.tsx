'use client';

import { Input } from '@studio/ui';
import { useEffect, useState } from 'react';
import { DeadLink } from '../../../components/dead-link.tsx';
import { FormError, Heading, MainAction } from '../../../components/form-parts.tsx';
import { NewPasswordField } from '../../../components/new-password-field.tsx';
import { Waking } from '../../../components/waking.tsx';
import { ApiError, callApi } from '../../../lib/api.ts';
import { useAction, useContinue, useLinkToken } from '../../../lib/hooks.ts';

interface Invitation {
  email: string;
  fullName: string;
  invitedBy: string | null;
  expiresAt: string;
}

const time = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

const isDeadLink = (error: ApiError | undefined) =>
  error?.code === 'NOT_FOUND' || error?.field('token') !== undefined;

export function InvitationForm() {
  const token = useLinkToken();
  const [invitation, setInvitation] = useState<Invitation>();
  const [findError, setFindError] = useState<ApiError>();
  const [password, setPassword] = useState('');
  const goOn = useContinue();
  const { pending, error, onSubmit } = useAction(async () => {
    await callApi('POST', '/auth/invitations/accept', { token, password });
    await goOn();
  });

  useEffect(() => {
    if (!token) return;
    callApi<Invitation>('POST', '/auth/invitations/find', { token })
      .then(setInvitation)
      .catch((problem: unknown) => {
        setFindError(problem instanceof ApiError ? problem : new ApiError());
      });
  }, [token]);

  if (token === '' || isDeadLink(findError) || isDeadLink(error)) {
    return (
      <DeadLink help="If you already chose a password, sign in. If not, ask the person who invited you to send a new one." />
    );
  }
  if (!invitation) return <Waking error={findError} />;
  return (
    <>
      <Heading title={`Welcome, ${invitation.fullName}`}>
        {invitation.invitedBy ?? 'RCIL'} invited you to the Learning Studio. Choose a password to
        begin.
      </Heading>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <Input
          label="Email"
          type="email"
          autoComplete="username"
          readOnly
          value={invitation.email}
        />
        <NewPasswordField
          label="Password"
          value={password}
          onChange={setPassword}
          error={error?.field('password')}
        />
        <FormError>{error?.summary}</FormError>
        <MainAction type="submit" loading={pending} loadingLabel="Creating account...">
          Create my account
        </MainAction>
      </form>
      <p className="s-small s-muted text-center">
        This invitation works until {time.format(new Date(invitation.expiresAt))}.
      </p>
    </>
  );
}
