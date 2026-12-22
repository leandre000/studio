import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import { queueEmail } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';

/** Counts a wrong password or code. The fifth locks the account and tells the person. */
export async function countFailure(
  trx: Transaction<DB>,
  box: SecretBox,
  userId: string,
  address: string | undefined,
  actorId: string | null = null,
): Promise<void> {
  const { rows } = await sql<{ until: Date | null }>`
    SELECT auth_record_failure(${userId}) AS until`.execute(trx);
  const until = rows[0]?.until;
  if (!until) return;
  await writeAudit(trx, {
    action: 'auth.locked',
    actorId,
    target: { type: 'user', id: userId },
    address,
  });
  await queueEmail(trx, box, {
    userId,
    template: 'account_locked',
    data: { until: until.toISOString() },
  });
}
