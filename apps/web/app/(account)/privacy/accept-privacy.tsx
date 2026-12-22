'use client';

import { PRIVACY_NOTICE_VERSION } from '@studio/shared';
import { FormError, MainAction } from '../../../components/form-parts.tsx';
import { callApi } from '../../../lib/api.ts';
import { useAction, useContinue, useSessionHere } from '../../../lib/hooks.ts';

export function AcceptPrivacy() {
  const { session, error: sessionError } = useSessionHere();
  const goOn = useContinue();
  const { pending, error, run } = useAction(async () => {
    await callApi('POST', '/auth/privacy/accept', { version: PRIVACY_NOTICE_VERSION });
    await goOn();
  });
  const isStudent = session?.roles.includes('student');
  return (
    <div className="flex flex-col gap-3 pt-3">
      <FormError>{(sessionError ?? error)?.message}</FormError>
      <MainAction onClick={run} loading={pending || !session} loadingLabel="Opening...">
        {isStudent ? 'Accept and open My Studio' : 'Accept and continue'}
      </MainAction>
    </div>
  );
}
