import { sql } from 'kysely';
import type { Logger } from 'pino';
import type { Database } from '../database.ts';
import type { fetchAllowed } from '../egress.ts';
import type { EmailTemplates } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';
import { writeEmail } from './templates.ts';

const SEND_URL = 'https://api.resend.com/emails';
const SEND_WAIT_MS = 10_000;
const MAX_ATTEMPTS = 6;
/** Longer than sending can take, so that nobody else sends an email that is on its way. */
const CLAIM_MINUTES = 5;
const minutesUntilRetry = (attempts: number): number => 4 ** (attempts - 1);

interface Parts {
  database: Database;
  box: SecretBox;
  fetcher: typeof fetchAllowed;
  logger: Logger;
  /** Without one, emails stay in the queue. */
  apiKey: string | undefined;
  from: string;
}

interface Claimed {
  id: string;
  template: keyof EmailTemplates;
  payload_enc: Buffer;
  attempts: number;
  email: string;
  full_name: string;
}

/**
 * Sends what `queueEmail` put in the database. It looks when it is woken, and when an email is
 * due again, not all the time: a free-plan database has to be able to sleep.
 */
export class EmailSender {
  readonly #parts: Parts;
  #running: Promise<void> | undefined;
  #wokenAgain = false;
  #stopped = false;
  #timer: NodeJS.Timeout | undefined;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  /** Returns at once. Safe to call at any time, as often as you like. */
  wake(): void {
    if (this.#stopped || !this.#parts.apiKey) return;
    if (this.#running) {
      this.#wokenAgain = true;
      return;
    }
    clearTimeout(this.#timer);
    this.#running = this.#sendAllDue()
      .catch((error: unknown) => {
        this.#parts.logger.error({ err: error }, 'sending email stopped');
        this.#wakeIn(60_000);
      })
      .finally(() => {
        this.#running = undefined;
        if (this.#wokenAgain) {
          this.#wokenAgain = false;
          this.wake();
        }
      });
  }

  /** Resolves once nothing is being sent. */
  async idle(): Promise<void> {
    while (this.#running) await this.#running;
  }

  /** Finishes the email being sent, then sends no more. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    await this.#running;
  }

  #wakeIn(delay: number): void {
    if (this.#stopped) return;
    this.#timer = setTimeout(() => {
      this.wake();
    }, delay).unref();
  }

  async #sendAllDue(): Promise<void> {
    while (!this.#stopped) {
      const email = await this.#claim();
      if (!email) break;
      await this.#finish(email, await this.#send(email));
    }
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(next_attempt_at) - now())::float * 1000 AS wait
          FROM email_outbox WHERE status = 'pending'`.execute(trx),
    );
    const wait = rows[0]?.wait;
    if (typeof wait === 'number') this.#wakeIn(Math.max(wait, 1_000));
  }

  /** Takes the next one that is due. It comes back by itself if this process stops halfway. */
  async #claim(): Promise<Claimed | undefined> {
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<Claimed>`
        UPDATE email_outbox o
           SET attempts = attempts + 1,
               next_attempt_at = now() + make_interval(mins => ${CLAIM_MINUTES})
          FROM users u
         WHERE u.id = o.user_id
           AND o.id = (SELECT id FROM email_outbox
                        WHERE status = 'pending' AND next_attempt_at <= now()
                        ORDER BY next_attempt_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING o.id, o.template, o.payload_enc, o.attempts, u.email, u.full_name`.execute(trx),
    );
    return rows[0];
  }

  /** Returns what went wrong, if anything did. */
  async #send({ id, template, payload_enc, email, full_name }: Claimed): Promise<string | null> {
    const { box, fetcher, apiKey, from } = this.#parts;
    try {
      const data = JSON.parse(box.open(payload_enc, id)) as EmailTemplates[typeof template];
      const response = await fetcher(SEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey ?? ''}`,
          'Content-Type': 'application/json',
          // If an earlier try did arrive, Resend does not send it twice.
          'Idempotency-Key': id,
        },
        body: JSON.stringify({
          from,
          to: 'to' in data ? data.to : email,
          ...writeEmail(template, full_name, data),
        }),
        signal: AbortSignal.timeout(SEND_WAIT_MS),
      });
      if (response.ok) return null;
      // The name only. The message can repeat the address.
      const problem = (await response.json().catch(() => null)) as { name?: unknown } | null;
      const name = typeof problem?.name === 'string' ? problem.name.slice(0, 60) : 'no reason';
      return `${response.status} ${name}`;
    } catch (error) {
      return error instanceof Error ? error.name : 'unknown';
    }
  }

  async #finish({ id, template, attempts }: Claimed, problem: string | null): Promise<void> {
    const status = problem === null ? 'sent' : attempts < MAX_ATTEMPTS ? 'pending' : 'failed';
    await this.#parts.database.as('system', (trx) =>
      trx
        .updateTable('email_outbox')
        .set({
          status,
          last_error: problem,
          ...(status === 'sent' && { sent_at: sql<Date>`now()` }),
          // Links in it still work, so it is not kept longer than needed.
          ...(status !== 'pending' && { payload_enc: null }),
          ...(status === 'pending' && {
            next_attempt_at: sql<Date>`now() + make_interval(mins => ${minutesUntilRetry(attempts)})`,
          }),
        })
        .where('id', '=', id)
        .execute(),
    );
    const entry = { emailId: id, template, attempts };
    if (problem === null) this.#parts.logger.info(entry, 'email sent');
    else this.#parts.logger.warn({ ...entry, problem, status }, 'email not sent');
  }
}
