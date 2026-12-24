import type { DB } from '@studio/db';
import type { NotificationKind } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { newId } from '../ids.ts';
import { queueEmail } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';

/** One piece of evidence, a section of a workbook, or a paper. */
export type About =
  | {
      artifactId: string;
      /** For staff only. */
      reviewItemId?: string;
    }
  | { sectionId: string; workbookId: string; isForStaff: boolean }
  | { paperId: string; isForStaff: boolean };

/** Where a notification leads: to the review or the conversation, beside the text, or to a paper. */
export function pathOf(about: About): string {
  if ('sectionId' in about) {
    const { sectionId, workbookId, isForStaff } = about;
    return `${isForStaff ? '/ops/cohorts' : '/studio/workbook'}/${workbookId}?comments=${sectionId}`;
  }
  if ('paperId' in about) {
    return about.isForStaff ? `/ops/publications?paper=${about.paperId}` : '/studio/portfolio';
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
    kind: Exclude<NotificationKind, 'review_due'>;
    title: string;
    about: About;
  },
): Promise<void> {
  const { userId, kind, title, about } = news;
  if (!(await tell(trx, news)) || !(await wantsEmail(trx, userId, kind))) return;
  await queueEmail(trx, box, {
    userId,
    template: kind,
    data: { title, link: `${appOrigin}${pathOf(about)}` },
  });
}

/** In the studio only. Returns whether it is news. */
export async function tell(
  trx: Transaction<DB>,
  { userId, kind, about }: { userId: string; kind: NotificationKind; about: About },
): Promise<boolean> {
  const added = await trx
    .insertInto('notifications')
    .values({
      id: newId(),
      user_id: userId,
      kind,
      ...('sectionId' in about
        ? { section_id: about.sectionId }
        : 'paperId' in about
          ? { publication_id: about.paperId }
          : { artifact_id: about.artifactId, review_item_id: about.reviewItemId ?? null }),
    })
    // Ten comments beside one section are one piece of news, until it is read.
    .onConflict((conflict) => conflict.doNothing())
    .executeTakeFirst();
  return added.numInsertedOrUpdatedRows !== 0n;
}

export async function wantsEmail(
  trx: Transaction<DB>,
  userId: string,
  kind: NotificationKind,
): Promise<boolean> {
  const { rows } = await sql<{ wanted: boolean }>`
    SELECT wants_email(${userId}, ${kind}) AS wanted`.execute(trx);
  return rows[0]?.wanted === true;
}
