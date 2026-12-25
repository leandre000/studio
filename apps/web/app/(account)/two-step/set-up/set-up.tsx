'use client';

import { Button } from '@studio/ui';
import { useEffect, useState } from 'react';
import { CodeField } from '../../../../components/code-field.tsx';
import { FormError, Heading, MainAction } from '../../../../components/form-parts.tsx';
import { QrCode } from '../../../../components/qr-code.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { ApiError, callApi } from '../../../../lib/api.ts';
import { useAction, useContinue, useSessionHere } from '../../../../lib/hooks.ts';
import type { Session } from '../../../../lib/session.ts';

interface Setup {
  secret: string;
  uri: string;
}

/** Staff come here when they first sign in. Students can choose to, from their settings. */
const canSetUp = (session: Session) =>
  session.mfa === 'set_up' || (session.mfa === 'done' && !session.mfaEnabled);

export function SetUp() {
  const { session, error: sessionError } = useSessionHere(canSetUp);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>();
  if (recoveryCodes) return <RecoveryCodes codes={recoveryCodes} />;
  if (!session) return <Waking error={sessionError} />;
  return <ConnectApp onDone={setRecoveryCodes} />;
}

function ConnectApp({ onDone }: { onDone: (recoveryCodes: string[]) => void }) {
  const [setup, setSetup] = useState<Setup>();
  const [setupError, setSetupError] = useState<ApiError>();
  const [code, setCode] = useState('');
  useEffect(() => {
    callApi<Setup>('POST', '/auth/mfa/enroll')
      .then(setSetup)
      .catch((problem: unknown) => {
        setSetupError(problem instanceof ApiError ? problem : new ApiError());
      });
  }, []);
  const { pending, error, onSubmit } = useAction(async () => {
    const answer = await callApi<{ recoveryCodes: string[] }>('POST', '/auth/mfa/confirm', {
      code,
    });
    onDone(answer.recoveryCodes);
  });
  if (!setup) return <Waking error={setupError} />;
  return (
    <>
      <Heading title="Add two-step sign-in">
        You will sign in with your password and a code from your phone. This keeps student work safe
        if someone learns your password.
      </Heading>
      <ol className="flex list-decimal flex-col gap-5 pl-5">
        <li>Install an authenticator app on your phone, if you do not have one.</li>
        <li>
          <p>In the app, add a new entry and scan this square.</p>
          <div className="mt-3 flex flex-col gap-3">
            <QrCode text={setup.uri} label="Square to scan with your authenticator app" />
            {/* Never hidden, because nobody on the staff gets in without one of these. */}
            <a href={setup.uri} className="s-btn s-btn--secondary self-start md:hidden">
              Open the app on this phone
            </a>
            <div>
              <p className="s-small s-muted">Or type this key into the app:</p>
              <p data-key className="font-mono break-all">
                {setup.secret.match(/.{1,4}/g)?.join(' ')}
              </p>
            </div>
          </div>
        </li>
        <li>Type the 6 digits that the new entry shows.</li>
      </ol>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <CodeField
          label="6-digit code"
          value={code}
          onChange={setCode}
          error={error?.field('code')}
        />
        <FormError>{error?.summary}</FormError>
        <MainAction type="submit" loading={pending} loadingLabel="Checking...">
          Turn on two-step sign-in
        </MainAction>
      </form>
    </>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const goOn = useContinue();
  const { pending, error, run } = useAction(goOn);
  const text = `RCIL Learning Studio recovery codes. Each works once.\n\n${codes.join('\n')}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'learning-studio-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <Heading title="Save your recovery codes">
        If you lose your phone, one of these signs you in instead. Each works once, and we cannot
        show them again.
      </Heading>
      <ul className="border-line grid grid-cols-1 gap-x-6 gap-y-2 rounded-[20px] border p-5 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button fullWidth onClick={download}>
        Download the codes
      </Button>
      <FormError>{error?.message}</FormError>
      <MainAction onClick={run} loading={pending} loadingLabel="Opening...">
        I have saved them, continue
      </MainAction>
    </>
  );
}
