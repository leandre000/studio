import { sql } from 'kysely';
import type { Logger } from 'pino';
import type { Database } from '../database.ts';
import { JobLoop } from '../job-loop.ts';
import type { EmailTemplates } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';
import { settingsIn } from '../settings/settings.ts';
import type { SendEmail } from './services.ts';
import { writeEmail } from './templates.ts';

/** No such address can exist (RFC 2606). The made-up people of the test site have one. */
const NOWHERE = '.invalid';
const MAX_ATTEMPTS = 6;
/** Longer than sending can take, so that nobody else sends an email that is on its way. */
const CLAIM_MINUTES = 5;
const minutesUntilRetry = (attempts: number): number => 4 ** (attempts - 1);

interface Parts {
  database: Database;
  box: SecretBox;
  logger: Logger;
  /** Without one, emails stay in the queue. */
  service: SendEmail | undefined;
  appOrigin: string;
}

interface Claimed {
  id: string;
  template: keyof EmailTemplates;
  payload_enc: Buffer;
  attempts: number;
  email: string;
  full_name: string;
}

/** Sends what `queueEmail` put in the database. */
export class EmailSender extends JobLoop {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    super('sending email', parts.logger);
    this.#parts = parts;
  }

  protected get canRun(): boolean {
    return this.#parts.service !== undefined;
  }

  protected async doNext(): Promise<boolean> {
    const email = await this.#claim();
    if (email) await this.#finish(email, await this.#send(email));
    return email !== undefined;
  }

  protected async msUntilNext(): Promise<number | null> {
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(next_attempt_at) - now())::float * 1000 AS wait
          FROM email_outbox WHERE status = 'pending'`.execute(trx),
    );
    return rows[0]?.wait ?? null;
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
    const { database, box, service, appOrigin } = this.#parts;
    if (!service) return 'no service';
    try {
      const data = JSON.parse(box.open(payload_enc, id)) as EmailTemplates[typeof template];
      const to = 'to' in data ? data.to : email;
      if (to.endsWith(NOWHERE)) return null;
      const settings = await database.as('system', settingsIn);
      return await service({
        id,
        to,
        ...writeEmail(template, full_name, data, { settings, appOrigin }),
      });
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
