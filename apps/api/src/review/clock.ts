import type { DB } from '@studio/db';
import { limitsAt } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Logger } from 'pino';
import type { Database } from '../database.ts';
import { JobLoop } from '../job-loop.ts';
import { pathOf, tell, wantsEmail } from '../notifications/notify.ts';
import { queueEmail } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';
import { settingsIn } from '../settings/settings.ts';

const MINUTE = 60_000;
/** Often enough for a warning that comes hours ahead. */
const LOOK_EVERY_MS = 15 * MINUTE;
const CLEAN_EVERY_MS = 24 * 60 * MINUTE;

interface Parts {
  database: Database;
  box: SecretBox;
  logger: Logger;
  appOrigin: string;
  /** Called once there are emails to send. */
  sendEmail: () => void;
  now?: () => number;
}

interface Due {
  review_item_id: string;
  artifact_id: string;
  title: string;
  person: string;
}

/**
 * Warns staff before a student has waited too long (FR-NTF-001), and sends the daily summary
 * (FR-NTF-003). Once a day it also deletes what has expired. The database remembers what was sent, so it can look at any time, and in
 * several places at once.
 */
export class ReviewClock extends JobLoop {
  readonly #parts: Parts;
  #lookedAt = -Infinity;
  #cleanedAt = -Infinity;

  constructor(parts: Parts) {
    super('watching reviews', parts.logger);
    this.#parts = parts;
  }

  protected readonly canRun = true;

  /** Looks, unless it did a moment ago. */
  wakeSometimes(): void {
    if (Date.now() - this.#lookedAt < LOOK_EVERY_MS) return;
    this.#lookedAt = Date.now();
    this.wake();
  }

  protected async doNext(): Promise<boolean> {
    const { database, sendEmail, now = Date.now } = this.#parts;
    const emails = await database.as('system', async (trx) => {
      const moment = now();
      const limits = limitsAt(moment, (await settingsIn(trx)).review);
      const due = new Date(limits.atRisk);
      const late = new Date(limits.late);
      return (await this.#warn(trx, due)) + (await this.#sumUp(trx, new Date(moment), due, late));
    });
    if (emails > 0) sendEmail();
    if (now() - this.#cleanedAt >= CLEAN_EVERY_MS) {
      await this.#clean(new Date(now()));
      this.#cleanedAt = now();
    }
    return false;
  }

  /** Deletes what has been kept long enough (NFR-CMP-002). */
  async #clean(moment: Date): Promise<void> {
    const { database, logger } = this.#parts;
    const { rows } = await database.as('system', (trx) =>
      sql<{
        deleted: number;
      }>`SELECT delete_expired(${moment}) + remove_unused_files(${moment}) AS deleted`.execute(trx),
    );
    const deleted = rows[0]?.deleted ?? 0;
    if (deleted > 0) logger.info({ deleted }, 'deleted what had expired');
  }

  /** The next request looks again, such as the hourly one in vercel.json. A timer would keep the database awake for nothing. */
  protected msUntilNext(): Promise<null> {
    return Promise.resolve(null);
  }

  /** Each piece of evidence is one notification. Somebody with several gets one email. */
  async #warn(trx: Transaction<DB>, due: Date): Promise<number> {
    const { box, appOrigin } = this.#parts;
    const { rows } = await sql<Due>`
      SELECT * FROM claim_due_reviews(${due}) ORDER BY review_item_id`.execute(trx);
    let emails = 0;
    for (const [userId, theirs] of Map.groupBy(rows, (row) => row.person)) {
      const reviews = theirs.map((row) => ({
        artifactId: row.artifact_id,
        reviewItemId: row.review_item_id,
      }));
      for (const about of reviews) await tell(trx, { userId, kind: 'review_due', about });
      const [first] = theirs;
      if (!first || !(await wantsEmail(trx, userId, 'review_due'))) continue;
      const path =
        theirs.length === 1
          ? pathOf({ artifactId: first.artifact_id, reviewItemId: first.review_item_id })
          : '/ops/queue';
      await queueEmail(trx, box, {
        userId,
        template: 'review_due',
        data: { title: first.title, others: theirs.length - 1, link: `${appOrigin}${path}` },
      });
      emails += 1;
    }
    return emails;
  }

  async #sumUp(trx: Transaction<DB>, moment: Date, due: Date, late: Date): Promise<number> {
    const { box, appOrigin } = this.#parts;
    const { rows } = await sql<{ person: string; waiting: number; due: number; late: number }>`
      SELECT * FROM claim_summaries(${moment}, ${due}, ${late})`.execute(trx);
    for (const { person, ...counts } of rows) {
      await queueEmail(trx, box, {
        userId: person,
        template: 'daily_summary',
        data: { ...counts, link: `${appOrigin}/ops/queue` },
      });
    }
    return rows.length;
  }
}
