import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';

export interface AuditEntry {
  action: string;
  /** The person signed in, or `null` when nobody was yet. */
  actorId: string | null;
  target?: { type: string; id: string };
  /** IDs and codes only. Never names, emails or anything typed. */
  detail?: Record<string, unknown>;
  address: string | undefined;
}

export async function writeAudit(trx: Transaction<DB>, entry: AuditEntry): Promise<void> {
  // Most people may add entries but not read them, so the ID is taken first.
  const { rows } = await sql<{ id: string }>`
    SELECT nextval('audit_log_id_seq') AS id`.execute(trx);
  const id = rows[0]?.id;
  if (id === undefined) throw new Error('No audit ID');
  await trx
    .insertInto('audit_log')
    .values({
      id,
      actor_id: entry.actorId,
      action: entry.action,
      target_type: entry.target?.type,
      target_id: entry.target?.id,
      detail: JSON.stringify(entry.detail ?? {}),
    })
    .execute();
  // Kept apart from the entry, because addresses are deleted much sooner.
  if (entry.address) {
    await trx.insertInto('audit_ip').values({ audit_id: id, ip: entry.address }).execute();
  }
}
