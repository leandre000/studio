import type { DB } from '@studio/db';
import type { NotificationKind } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../database.ts';
import type { Identity } from '../request-context.ts';
import type {
  NotificationInbox,
  NotificationPrefChanges,
  NotificationPrefs,
  ReadNow,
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
        .select(['n.created_at', 'a.title', 's.id as section_id', 's.title as section_title'])
        .select(['m.title as module_title', 's.workbook_id', 'w.owner_id'])
        .select(['p.id as paper_id', 'p.title as paper_title', 'p.author_id'])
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
          ...whatOf(row, identity.userId),
          isRead: row.read_at !== null,
          createdAt: row.created_at.toISOString(),
        })),
      };
    });
  }

  async countUnread(identity: Identity): Promise<number> {
    return this.#database.as(identity, (trx) => unread(trx, identity.userId));
  }

  async markRead(identity: Identity, { artifactId, sectionId, paperId }: ReadNow): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      let mine = trx
        .updateTable('notifications')
        .set({ read_at: sql<Date>`now()` })
        .where('user_id', '=', identity.userId)
        .where('read_at', 'is', null);
      if (artifactId !== undefined) mine = mine.where('artifact_id', '=', artifactId);
      if (paperId !== undefined) mine = mine.where('publication_id', '=', paperId);
      if (sectionId !== undefined) mine = mine.where('section_id', '=', sectionId);
      await mine.execute();
    });
  }

  async prefs(identity: Identity): Promise<NotificationPrefs> {
    const row = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('notification_prefs')
        .where('user_id', '=', identity.userId)
        .select(['feedback_email', 'reviews_email', 'summary_email'])
        .executeTakeFirst(),
    );
    return {
      feedbackEmail: row?.feedback_email ?? true,
      reviewsEmail: row?.reviews_email ?? true,
      summaryEmail: row?.summary_email ?? false,
    };
  }

  async changePrefs(
    identity: Identity,
    { feedbackEmail, reviewsEmail, summaryEmail }: NotificationPrefChanges,
  ): Promise<void> {
    const changes = {
      ...(feedbackEmail !== undefined && { feedback_email: feedbackEmail }),
      ...(reviewsEmail !== undefined && { reviews_email: reviewsEmail }),
      ...(summaryEmail !== undefined && {
        summary_email: summaryEmail,
        // The first one comes tomorrow morning, not a minute after somebody asks for it.
        last_summary_on: sql<Date>`(now() AT TIME ZONE 'Africa/Kigali')::date`,
      }),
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

/** What it is about, and where to open it. The joins below find one of the three. */
function whatOf(
  row: {
    artifact_id: string | null;
    review_item_id: string | null;
    title: string | null;
    section_id: string | null;
    section_title: string | null;
    module_title: string | null;
    workbook_id: string | null;
    owner_id: string | null;
    paper_id: string | null;
    paper_title: string | null;
    author_id: string | null;
  },
  userId: string,
): { title: string; href: string } {
  const { artifact_id: artifactId, section_id: sectionId, workbook_id: workbookId } = row;
  if (sectionId !== null && workbookId !== null) {
    const isForStaff = row.owner_id !== userId;
    return {
      title: `${row.module_title ?? ''}: ${row.section_title ?? ''}`,
      href: pathOf({ sectionId, workbookId, isForStaff }),
    };
  }
  if (row.paper_id !== null) {
    const isForStaff = row.author_id !== userId;
    return { title: row.paper_title ?? '', href: pathOf({ paperId: row.paper_id, isForStaff }) };
  }
  if (artifactId === null) throw new Error('A notification about nothing');
  return {
    title: row.title ?? '',
    href: pathOf({ artifactId, ...(row.review_item_id && { reviewItemId: row.review_item_id }) }),
  };
}

/** Not about work that is gone, or that this person may no longer see. */
const about = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('notifications as n')
    .leftJoin('artifacts as a', (join) =>
      join.onRef('a.id', '=', 'n.artifact_id').on('a.deleted_at', 'is', null),
    )
    .leftJoin('workbook_sections as s', 's.id', 'n.section_id')
    .leftJoin('workbooks as w', 'w.id', 's.workbook_id')
    .leftJoin('modules as m', 'm.id', 'w.module_id')
    .leftJoin('publications as p', 'p.id', 'n.publication_id')
    .where('n.user_id', '=', userId)
    .where((eb) =>
      eb.or([eb('a.id', 'is not', null), eb('s.id', 'is not', null), eb('p.id', 'is not', null)]),
    );

async function unread(trx: Transaction<DB>, userId: string): Promise<number> {
  const { count } = await about(trx, userId)
    .where('n.read_at', 'is', null)
    .select(sql<number>`count(*)::int`.as('count'))
    .executeTakeFirstOrThrow();
  return count;
}
