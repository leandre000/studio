import type { Config } from '../config.ts';
import type { fetchAllowed } from '../egress.ts';
import type { EmailText } from './templates.ts';

interface Outgoing extends EmailText {
  /** The same at every try, so that a service can tell that it has sent this one already. */
  id: string;
  to: string;
}
/** Sends one email. Returns what went wrong, if anything did. */
export type SendEmail = (email: Outgoing) => Promise<string | null>;

const SEND_WAIT_MS = 10_000;

/** The name of the problem only. The message can repeat somebody's address. */
async function problemOf(response: Response, field: 'name' | 'code'): Promise<string> {
  const problem = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const name = problem?.[field];
  return typeof name === 'string' ? name.slice(0, 60) : 'no reason';
}

/** "RCIL Learning Studio <studio@example.org>" in its two parts. */
function senderOf(from: string): { name: string; email: string } {
  const [, name = 'RCIL Learning Studio', email = from] = /^(.*?)\s*<(.+)>$/.exec(from) ?? [];
  return { name, email };
}

const RESEND_TEST_ADDRESS = '@resend.dev';

/**
 * Brevo, once there is an address that it may send from: it reaches everybody without a domain of
 * our own. Otherwise Resend, which then only reaches the owner of the account.
 */
export function emailServiceFrom(
  {
    BREVO_API_KEY: brevoKey,
    RESEND_API_KEY: resendKey,
    EMAIL_FROM: from,
  }: Pick<Config, 'BREVO_API_KEY' | 'RESEND_API_KEY' | 'EMAIL_FROM'>,
  fetcher: typeof fetchAllowed,
): SendEmail | undefined {
  const post = (url: string, headers: Record<string, string>, body: unknown) =>
    fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_WAIT_MS),
    });

  if (brevoKey && !from.includes(RESEND_TEST_ADDRESS)) {
    return async ({ id, to, subject, text }) => {
      const response = await post(
        'https://api.brevo.com/v3/smtp/email',
        { 'api-key': brevoKey },
        {
          sender: senderOf(from),
          to: [{ email: to }],
          subject,
          // Without the designed version: Brevo sends each link in one through an address of its
          // own, also those that open an account, and its free plan cannot turn that off.
          textContent: text,
          headers: { IdempotencyKey: id },
        },
      );
      if (response.ok) return null;
      const problem = await problemOf(response, 'code');
      // An earlier try did arrive.
      return problem === 'duplicate_request' ? null : `${response.status} ${problem}`;
    };
  }
  if (!resendKey) return undefined;
  return async ({ id, ...email }) => {
    const response = await post(
      'https://api.resend.com/emails',
      { Authorization: `Bearer ${resendKey}`, 'Idempotency-Key': id },
      { from, ...email },
    );
    return response.ok ? null : `${response.status} ${await problemOf(response, 'name')}`;
  };
}
