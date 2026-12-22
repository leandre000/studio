'use client';

import { Button, GlassCard, Input } from '@studio/ui';
import { useState } from 'react';
import {
  FormError,
  GhostLink,
  Heading,
  MainAction,
  MainLink,
} from '../../../components/form-parts.tsx';
import { Picture } from '../../../components/picture.tsx';
import { callApi } from '../../../lib/api.ts';
import { useAction } from '../../../lib/hooks.ts';

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [timesSent, setTimesSent] = useState(0);
  const { pending, error, run, onSubmit } = useAction(async () => {
    await callApi('POST', '/auth/password/forgot', { email });
    setTimesSent((times) => times + 1);
  });

  if (timesSent > 0) {
    return (
      <>
        <div role="status" className="flex flex-col gap-3">
          <Picture name="envelope" />
          <Heading title="Check your email">
            If {email} has an account, a reset link is on its way. It works once, for 30 minutes.
          </Heading>
          {timesSent > 1 && <p className="s-small">We sent it again.</p>}
        </div>
        <GlassCard className="flex flex-col gap-1 px-5 py-4">
          <h2 className="font-bold">Nothing after a few minutes?</h2>
          <p className="s-small s-muted">
            Look in your spam folder, or ask your course lead to check the address on your account.
          </p>
        </GlassCard>
        <FormError>{error?.message}</FormError>
        <MainLink href="/sign-in">Back to sign in</MainLink>
        <Button variant="ghost" fullWidth onClick={run} loading={pending} loadingLabel="Sending...">
          Send the link again
        </Button>
      </>
    );
  }
  return (
    <>
      <Heading title="Reset your password">
        Tell us your email and we will send a link to set a new one.
      </Heading>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <Input
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          error={error?.field('email')}
        />
        <FormError>{error?.summary}</FormError>
        <MainAction type="submit" loading={pending} loadingLabel="Sending...">
          Send reset link
        </MainAction>
      </form>
      <div className="flex justify-center">
        <GhostLink href="/sign-in">Back to sign in</GhostLink>
      </div>
    </>
  );
}
