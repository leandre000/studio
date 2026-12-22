'use client';

import { Button, Input } from '@studio/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CodeField } from '../../../components/code-field.tsx';
import { FormError, Heading, MainAction } from '../../../components/form-parts.tsx';
import { Picture } from '../../../components/picture.tsx';
import { Waking } from '../../../components/waking.tsx';
import { callApi } from '../../../lib/api.ts';
import { useAction, useContinue, useSessionHere } from '../../../lib/hooks.ts';

export function CodeForm() {
  const { session, error: sessionError } = useSessionHere();
  const router = useRouter();
  const goOn = useContinue();
  const [usesRecovery, setUsesRecovery] = useState(false);
  const [code, setCode] = useState('');
  const verify = useAction(async () => {
    await callApi('POST', '/auth/mfa/verify', usesRecovery ? { recoveryCode: code } : { code });
    await goOn();
  });
  const leave = useAction(async () => {
    await callApi('POST', '/auth/logout');
    router.replace('/sign-in');
  });
  if (!session) return <Waking error={sessionError} />;

  const { pending, error, onSubmit } = verify;
  return (
    <>
      <div className="flex flex-col gap-3">
        <Picture name="shield" />
        <Heading title={usesRecovery ? 'Use a recovery code' : 'Enter your code'}>
          {usesRecovery
            ? 'Type one of the codes you saved when you set up two-step sign-in. Each works once.'
            : 'Open your authenticator app and type the 6 digits shown for RCIL Learning Studio.'}
        </Heading>
      </div>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        {usesRecovery ? (
          <Input
            label="Recovery code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            minLength={16}
            maxLength={40}
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
            }}
            error={error?.field('code')}
          />
        ) : (
          <CodeField
            label="6-digit code"
            value={code}
            onChange={setCode}
            error={error?.field('code')}
          />
        )}
        <FormError>{error?.summary ?? leave.error?.message}</FormError>
        <MainAction type="submit" loading={pending} loadingLabel="Checking...">
          Verify and sign in
        </MainAction>
      </form>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          variant="ghost"
          onClick={() => {
            setUsesRecovery(!usesRecovery);
            setCode('');
          }}
        >
          {usesRecovery ? 'Use the app instead' : 'Use a recovery code'}
        </Button>
        <Button variant="ghost" onClick={leave.run} loading={leave.pending}>
          Back to sign in
        </Button>
      </div>
      <p className="s-small s-muted text-center text-balance">
        Staff accounts need this step because they can open student work.
      </p>
    </>
  );
}
