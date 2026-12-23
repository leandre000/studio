import type { DB } from '@studio/db';
import { AUDIT_GROUPS } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { Identity } from '../request-context.ts';
import type { AuditFilter, AuditPage } from './audit-log.controller.ts';

const PAGE = 50;
const EXPORT_LIMIT = 10_000;

async function entriesOf(
  trx: Transaction<DB>,
  { day, group, about }: AuditFilter,
  limit: number,
  before?: string,
): Promise<AuditPage> {
  const rows = await trx
    .selectFrom('audit_log')
    .$if(before !== undefined, (query) => query.where('id', '<', before ?? ''))
    .$if(day !== undefined, (query) =>
      query
        .where('at', '>=', sql<Date>`${day}::date::timestamp AT TIME ZONE 'Africa/Kigali'`)
        .where('at', '<', sql<Date>`(${day}::date + 1)::timestamp AT TIME ZONE 'Africa/Kigali'`),
    )
    .$if(group !== undefined, (query) =>
      query.where((or) =>
        or.or((group ? AUDIT_GROUPS[group] : []).map((start) => or('action', 'like', `${start}%`))),
      ),
    )
    .$if(about !== undefined, (query) =>
      query.where(
        sql<boolean>`(actor_id::text LIKE '%' || ${about} OR target_id::text LIKE '%' || ${about})`,
      ),
    )
    .orderBy('id', 'desc')
    .limit(limit + 1)
    .select(['id', 'at', 'action', 'actor_id', 'target_type', 'target_id'])
    .execute();
  const shown = rows.slice(0, limit);
  return {
    entries: shown.map((row) => ({
      id: row.id,
      at: row.at.toISOString(),
      action: row.action,
      actorId: row.actor_id,
      targetType: row.target_type,
      targetId: row.target_id,
    })),
    next: rows.length > limit ? (shown.at(-1)?.id ?? null) : null,
  };
}

/** Reading the audit log (FR-ADM-005). Nobody can change it, not even here. */
export class AuditLogService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity, filter: AuditFilter, before?: string): Promise<AuditPage> {
    return this.#database.as(identity, (trx) => entriesOf(trx, filter, PAGE, before));
  }

  async export(
    identity: Identity,
    filter: AuditFilter,
    address: string | undefined,
  ): Promise<AuditPage> {
    return this.#database.as(identity, async (trx) => {
      const page = await entriesOf(trx, filter, EXPORT_LIMIT);
      await writeAudit(trx, {
        action: 'audit.exported',
        actorId: identity.userId,
        detail: { entries: page.entries.length },
        address,
      });
      return page;
    });
  }
}
