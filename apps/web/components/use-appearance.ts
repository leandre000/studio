import { useToast } from '@studio/ui';
import { ApiError, callApi } from '../lib/api.ts';
import type { Session } from '../lib/session.ts';
import { usePortalSession } from './portal-session.tsx';

/** How the studio looks for the person who is signed in, on all their devices. */
export function useAppearance() {
  const { session, update } = usePortalSession();
  const toast = useToast();
  const { appearance } = session;

  /** Shows the change at once, and takes it back if it could not be saved. */
  const change = (part: Partial<Session['appearance']>) => {
    update({ appearance: { ...appearance, ...part } });
    callApi('PATCH', '/me', part).catch((problem: unknown) => {
      update({ appearance });
      toast({
        kind: 'problem',
        title: 'That was not saved',
        detail: problem instanceof ApiError ? problem.message : new ApiError().message,
      });
    });
  };
  return { appearance, change };
}
