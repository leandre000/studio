import { isDeepStrictEqual } from 'node:util';
import type { StudioSettings } from '@studio/shared';
import { sql } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { usualWording } from '../email/templates.ts';
import type { Identity } from '../request-context.ts';
import type { SettingsAnswer, StorageAnswer } from './settings.controller.ts';
import { rowsOf, settingsIn } from './settings.ts';

/** What administrators change without a developer (FR-ADM-006). */
export class SettingsService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async read(identity: Identity): Promise<SettingsAnswer> {
    return {
      settings: await this.#database.as(identity, settingsIn),
      usualEmails: usualWording(),
    };
  }

  async storage(identity: Identity): Promise<StorageAnswer> {
    return this.#database.as(identity, async (trx) => {
      const used = await sql<{ kind: string; files: number; bytes: string }>`
        SELECT * FROM files_used()`.execute(trx);
      const amountOf = (wanted: string) => {
        const row = used.rows.find(({ kind }) => kind === wanted);
        return { files: row?.files ?? 0, bytes: Number(row?.bytes ?? 0) };
      };
      const { rows: databases } = await sql<{ bytes: string }>`
        SELECT pg_database_size(current_database()) AS bytes`.execute(trx);
      const largest = await trx
        .selectFrom('artifact_versions as v')
        .innerJoin('artifacts as a', 'a.id', 'v.artifact_id')
        .innerJoin('users as u', 'u.id', 'a.owner_id')
        .where('v.file_gone_at', 'is', null)
        .where('v.state', '<>', 'rejected')
        .groupBy('u.id')
        .select((eb) => [
          'u.id',
          'u.full_name as name',
          eb.cast<number>(eb.fn.countAll(), 'integer').as('files'),
          sql<string>`sum(v.size_bytes)`.as('bytes'),
        ])
        .orderBy('bytes', 'desc')
        .limit(5)
        .execute();
      return {
        evidence: amountOf('evidence'),
        teaching: amountOf('teaching'),
        databaseBytes: Number(databases[0]?.bytes ?? 0),
        largest: largest.map((person) => ({ ...person, bytes: Number(person.bytes) })),
      };
    });
  }

  async save(
    identity: Identity,
    settings: StudioSettings,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const before = new Map(Object.entries(rowsOf(await settingsIn(trx))));
      const changed = Object.entries(rowsOf(settings)).filter(
        ([key, value]) => !isDeepStrictEqual(before.get(key), value),
      );
      if (changed.length === 0) return;
      await trx
        .insertInto('settings')
        .values(
          changed.map(([key, value]) => ({
            key,
            value: JSON.stringify(value),
            updated_by: identity.userId,
          })),
        )
        .onConflict((conflict) =>
          conflict.column('key').doUpdateSet((eb) => ({
            value: eb.ref('excluded.value'),
            updated_by: eb.ref('excluded.updated_by'),
          })),
        )
        .execute();
      await writeAudit(trx, {
        action: 'settings.changed',
        actorId: identity.userId,
        detail: { keys: changed.map(([key]) => key) },
        address,
      });
    });
  }
}
