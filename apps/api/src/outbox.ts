import type { DB } from '@studio/db';
import type { Transaction } from 'kysely';
import { newId } from './ids.ts';
import type { SecretBox } from './secret-box.ts';

/** What each email needs to be written. Links in here work, so they are encrypted. */
export interface EmailTemplates {
  invitation: { link: string };
  password_reset: { link: string };
  password_changed: { at: string };
  account_locked: { until: string };
  /** `to` is where these go, instead of the address on the account. */
  email_change: { to: string; link: string };
  email_changed: { to: string };
  mfa_on: { at: string };
  mfa_off: { at: string };
  /** For the student. `title` is what they called their evidence. */
  evidence_verified: { title: string; link: string };
  revision_requested: { title: string; link: string };
  new_feedback: { title: string; link: string };
  paper_approved: { title: string; link: string };
  paper_returned: { title: string; link: string };
  paper_removed: { title: string; link: string };
  /** For staff. */
  paper_waiting: { title: string; link: string };
  review_assigned: { title: string; link: string };
  /** `others` is how many more pieces of evidence are due as well. */
  review_due: { title: string; others: number; link: string };
  daily_summary: { waiting: number; due: number; late: number; link: string };
}

/**
 * Queues an email in the same transaction as the change it is about, so neither can
 * happen without the other. `EmailSender` sends it.
 */
export async function queueEmail<T extends keyof EmailTemplates>(
  trx: Transaction<DB>,
  box: SecretBox,
  email: { userId: string; template: T; data: EmailTemplates[T] },
): Promise<void> {
  const id = newId();
  await trx
    .insertInto('email_outbox')
    .values({
      id,
      user_id: email.userId,
      template: email.template,
      payload_enc: box.seal(JSON.stringify(email.data), id),
    })
    .execute();
}
