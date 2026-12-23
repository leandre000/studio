import type { DB } from '@studio/db';
import type { Transaction } from 'kysely';

/** Whether weekends count towards the time that a student waits. */
export async function pausesWeekends(trx: Transaction<DB>): Promise<boolean> {
  const setting = await trx
    .selectFrom('settings')
    .where('key', '=', 'sla.pause_weekends')
    .select('value')
    .executeTakeFirst();
  return setting?.value === true;
}
