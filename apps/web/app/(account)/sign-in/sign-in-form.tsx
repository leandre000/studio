'use client';

import { Input } from '@studio/ui';
import { useState } from 'react';
import { FormError, GhostLink, Heading, MainAction } from '../../../components/form-parts.tsx';
import { callApi } from '../../../lib/api.ts';
import { useAction, useContinue } from '../../../lib/hooks.ts';

export function SignInForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const goOn = useContinue();
  const { pending, error, onSubmit } = useAction(async () => {
    await callApi('POST', '/auth/login', { email, password });
    await goOn();
  });
  return (
    <>
      <Heading title="Welcome back">Sign in to pick up where you left off.</Heading>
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
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          error={error?.field('password')}
        />
        <FormError>{error?.summary}</FormError>
        <MainAction type="submit" loading={pending} loadingLabel="Signing in...">
          Sign in
        </MainAction>
      </form>
      <div className="flex justify-center">
        <GhostLink href="/forgot-password">Forgot password?</GhostLink>
      </div>
      <p className="s-small s-muted text-center text-balance">
        Accounts are by invitation. If you have an invitation email, open the link inside it.
      </p>
    </>
  );
}
