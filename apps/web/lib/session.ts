import type { Role } from '@studio/shared';
import type { Appearance } from '@studio/ui';
import { ApiError, callApi, rememberCsrfToken } from './api.ts';
import { takeChosenTheme } from './appearance.ts';
import { forgetOnDevice, getOrKept } from './offline.ts';
import { portalFor } from './portals.ts';

export interface Session {
  user: { id: string; email: string; fullName: string };
  roles: Role[];
  csrfToken: string;
  mfa: 'done' | 'verify' | 'set_up';
  privacyAccepted: boolean;
  mfaEnabled: boolean;
  /** Calm mode takes away the ring, the streak, the stars and achievements (FR-ENG-004). Pulse is a choice (FR-ENG-005). */
  appearance: Appearance & { calmMode: boolean; pulse: boolean; sound: boolean; haptics: boolean };
}

/** What was chosen before signing in goes to the account, once the account can be changed. */
function withChosenTheme(session: Session): Session {
  if (session.mfa !== 'done' || !session.privacyAccepted) return session;
  const theme = takeChosenTheme();
  if (!theme || theme === session.appearance.theme) return session;
  // If it is not saved, this visit still looks as it was chosen.
  callApi('PATCH', '/me', { theme }).catch(() => undefined);
  return { ...session, appearance: { ...session.appearance, theme } };
}

/** `null` when nobody is signed in. */
export async function getSession(): Promise<Session | null> {
  try {
    const session = await getOrKept<Session>('/auth/session');
    rememberCsrfToken(session.csrfToken);
    return withChosenTheme(session);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'AUTH_REQUIRED') {
      await forgetOnDevice();
      return null;
    }
    throw error;
  }
}

/** The next thing this person has to do, or the studio itself. */
export function nextPage(session: Session | null): string {
  if (!session) return '/sign-in';
  if (session.mfa === 'verify') return '/two-step';
  if (session.mfa === 'set_up') return '/two-step/set-up';
  if (!session.privacyAccepted) return '/privacy';
  return portalFor(session.roles).home;
}
