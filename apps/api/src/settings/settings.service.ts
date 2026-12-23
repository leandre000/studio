import { isDeepStrictEqual } from 'node:util';
import type { StudioSettings } from '@studio/shared';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { usualWording } from '../email/templates.ts';
import type { Identity } from '../request-context.ts';
import type { SettingsAnswer } from './settings.controller.ts';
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
