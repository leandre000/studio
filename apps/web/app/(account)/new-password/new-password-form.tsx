'use client';

import { useState } from 'react';
import { DeadLink } from '../../../components/dead-link.tsx';
import { FormError, Heading, MainAction } from '../../../components/form-parts.tsx';
import { NewPasswordField } from '../../../components/new-password-field.tsx';
import { callApi } from '../../../lib/api.ts';
import { useAction, useContinue, useLinkToken } from '../../../lib/hooks.ts';

export function NewPasswordForm() {
  const token = useLinkToken();
  const [password, setPassword] = useState('');
  const goOn = useContinue();
  const { pending, error, onSubmit } = useAction(async () => {
    await callApi('POST', '/auth/password/reset', { token, password });
    await goOn();
  });
  if (token === '' || error?.code === 'NOT_FOUND' || error?.field('token')) {
    return (
      <DeadLink help="Ask for a new one." href="/forgot-password" action="Get a new reset link" />
    );
  }
  return (
    <>
      <Heading title="Choose a new password">You will be signed out on every other device.</Heading>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <NewPasswordField
          label="New password"
          value={password}
          onChange={setPassword}
          error={error?.field('password')}
        />
        <FormError>{error?.summary}</FormError>
        <MainAction type="submit" loading={pending} loadingLabel="Setting password...">
          Set password and continue
        </MainAction>
      </form>
    </>
  );
}
