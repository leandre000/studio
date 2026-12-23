'use client';

import { Input } from '@studio/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Heading, MainAction } from '../../components/form-parts.tsx';
import { useAction } from '../../lib/hooks.ts';
import { openScreen } from '../../lib/live.ts';

export function CodeForm() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const { pending, error, onSubmit } = useAction(async () => {
    const id = await openScreen(code);
    router.push(`/live/${id}/projection`);
  });
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <Heading title="Open the class screen">
        Type the code from the host’s console. It only shows the class screen, so nobody signs in on
        this computer.
      </Heading>
      <Input
        label="Code"
        value={code}
        required
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="XXXX-XXXX"
        error={error?.message}
        onChange={({ target }) => {
          setCode(target.value.toUpperCase());
        }}
      />
      <MainAction type="submit" loading={pending}>
        Open the screen
      </MainAction>
    </form>
  );
}
