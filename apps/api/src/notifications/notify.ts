import type { DB } from '@studio/db';
import type { NotificationKind } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { newId } from '../ids.ts';
import { queueEmail } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';

/** One piece of evidence, or a section of a workbook. */
export type About =
  | {
      artifactId: string;
      /** For staff only. */
      reviewItemId?: string;
    }
  | { sectionId: string; workbookId: string; isForStaff: boolean };

/** Where a notification leads: to the review or the conversation, or beside the text. */
export function pathOf(about: About): string {
  if ('sectionId' in about) {
    const { sectionId, workbookId, isForStaff } = about;
    return `${isForStaff ? '/ops/cohorts' : '/studio/workbook'}/${workbookId}?comments=${sectionId}`;
  }
  return about.reviewItemId === undefined
    ? `/studio/feedback?about=${about.artifactId}`
    : `/ops/queue?item=${about.reviewItemId}`;
}

/**
 * Tells somebody in the studio, and by email unless they turned that off. In the same
 * transaction as the change it is about, so neither can happen without the other.
 */
export async function notify(
  trx: Transaction<DB>,
  { box, appOrigin }: { box: SecretBox; appOrigin: string },
  news: {
    userId: string;
    kind: NotificationKind;
    title: string;
    about: About;
  },
): Promise<void> {
  const { userId, kind, title, about } = news;
  const added = await trx
    .insertInto('notifications')
    .values({
      id: newId(),
      user_id: userId,
      kind,
      ...('sectionId' in about
        ? { section_id: about.sectionId }
        : { artifact_id: about.artifactId, review_item_id: about.reviewItemId ?? null }),
    })
    // Ten comments beside one section are one piece of news, until it is read.
    .onConflict((conflict) => conflict.doNothing())
    .executeTakeFirst();
  if (added.numInsertedOrUpdatedRows === 0n) return;
  const { rows } = await sql<{ wanted: boolean }>`
    SELECT wants_email(${userId}, ${kind}) AS wanted`.execute(trx);
  if (!rows[0]?.wanted) return;
  await queueEmail(trx, box, {
    userId,
    template: kind,
    data: { title, link: `${appOrigin}${pathOf(about)}` },
  });
}
