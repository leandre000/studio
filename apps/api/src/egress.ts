/**
 * Hosts the API may call over HTTP. An AI host may be added only through a change request (FR-AIR-007).
 */
export const ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  // Has this password leaked? (TDB 5.2)
  'api.pwnedpasswords.com',
  // Sends the emails.
  'api.brevo.com',
  'api.resend.com',
]);

/** The only way out over HTTP. A lint rule stops other code from using `fetch` directly. */
export async function fetchAllowed(
  url: string,
  init: RequestInit = {},
  allowed: ReadonlySet<string> = ALLOWED_HOSTS,
): Promise<Response> {
  const { hostname, protocol } = new URL(url);
  // The host only: the rest of an address can hold a token.
  const secure = protocol === 'https:' || hostname === 'localhost';
  if (!secure || !allowed.has(hostname)) {
    throw new Error(`Calls to ${hostname} are not allowed`);
  }
  // A redirect could lead to a host that is not on the list.
  return fetch(url, { ...init, redirect: 'error' });
}
