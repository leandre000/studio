import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

/** 256 random bits. The person gets the token; the database only ever sees its hash. */
export function newToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();

/** The `__Host-` prefix makes browsers insist on HTTPS, this exact host and the whole site. */
export const SESSION_COOKIE = '__Host-rcil_session';
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

export function readSessionToken(request: Request): string | undefined {
  const cookies = request.get('cookie')?.split(/;\s*/) ?? [];
  return cookies
    .find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
}

export function setSessionToken(response: Response, token: string, maxAgeMs: number): void {
  response.cookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: maxAgeMs });
}

export function clearSessionToken(response: Response): void {
  response.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
}
