import type { DB } from '@studio/db';
import type { NotificationKind } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../database.ts';
import type { Identity } from '../request-context.ts';
import type {
  NotificationInbox,
  NotificationPrefChanges,
  NotificationPrefs,
} from './notifications.controller.ts';
import { pathOf } from './notify.ts';

const MOST_SHOWN = 50;

export class NotificationsService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity): Promise<NotificationInbox> {
    return this.#database.as(identity, async (trx) => {
      const rows = await about(trx, identity.userId)
        .select(['n.id', 'n.kind', 'n.artifact_id', 'n.review_item_id', 'n.read_at'])
        .select(['n.created_at', 'a.title'])
        .orderBy('n.created_at', 'desc')
        .orderBy('n.id', 'desc')
        .limit(MOST_SHOWN)
        .execute();
      return {
        unread: await unread(trx, identity.userId),
        items: rows.map((row) => ({
          id: row.id,
          // The database only accepts these values.
          kind: row.kind as NotificationKind,
          title: row.title,
          href: pathOf(row.artifact_id, row.review_item_id),
          isRead: row.read_at !== null,
          createdAt: row.created_at.toISOString(),
        })),
      };
    });
  }

  async countUnread(identity: Identity): Promise<number> {
    return this.#database.as(identity, (trx) => unread(trx, identity.userId));
  }

  async markRead(identity: Identity, artifactId: string | undefined): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const mine = trx
        .updateTable('notifications')
        .set({ read_at: sql<Date>`now()` })
        .where('user_id', '=', identity.userId)
        .where('read_at', 'is', null);
      await (
        artifactId === undefined ? mine : mine.where('artifact_id', '=', artifactId)
      ).execute();
    });
  }

  async prefs(identity: Identity): Promise<NotificationPrefs> {
    const row = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('notification_prefs')
        .where('user_id', '=', identity.userId)
        .select(['feedback_email', 'reviews_email'])
        .executeTakeFirst(),
    );
    return {
      feedbackEmail: row?.feedback_email ?? true,
      reviewsEmail: row?.reviews_email ?? true,
    };
  }

  async changePrefs(
    identity: Identity,
    { feedbackEmail, reviewsEmail }: NotificationPrefChanges,
  ): Promise<void> {
    const changes = {
      ...(feedbackEmail !== undefined && { feedback_email: feedbackEmail }),
      ...(reviewsEmail !== undefined && { reviews_email: reviewsEmail }),
    };
    if (Object.keys(changes).length === 0) return;
    await this.#database.as(identity, (trx) =>
      trx
        .insertInto('notification_prefs')
        .values({ user_id: identity.userId, ...changes })
        .onConflict((conflict) => conflict.column('user_id').doUpdateSet(changes))
        .execute(),
    );
  }
}

/** Not about evidence that is gone, or that this person may no longer see. */
const about = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('notifications as n')
    .innerJoin('artifacts as a', 'a.id', 'n.artifact_id')
    .where('n.user_id', '=', userId)
    .where('a.deleted_at', 'is', null);

async function unread(trx: Transaction<DB>, userId: string): Promise<number> {
  const { count } = await about(trx, userId)
    .where('n.read_at', 'is', null)
    .select(sql<number>`count(*)::int`.as('count'))
    .executeTakeFirstOrThrow();
  return count;
}
