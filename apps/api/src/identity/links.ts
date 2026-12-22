import { Problem } from '../problem.ts';

/** The token goes after `#`, so it never reaches a server log or another site. */
export const linkTo = (
  appOrigin: string,
  page: 'invitation' | 'new-password' | 'verify-email',
  token: string,
): string => `${appOrigin}/${page}#${token}`;

export const deadLink = () =>
  new Problem('NOT_FOUND', { detail: 'This link has expired or has already been used' });
