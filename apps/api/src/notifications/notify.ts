import type { DB } from '@studio/db';
import type { NotificationKind } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { newId } from '../ids.ts';
import { queueEmail } from '../outbox.ts';
import type { SecretBox } from '../secret-box.ts';

/** Where a notification leads: staff to the review, a student to the conversation. */
export const pathOf = (artifactId: string, reviewItemId: string | null): string =>
  reviewItemId === null
    ? `/studio/feedback?about=${artifactId}`
    : `/ops/queue?item=${reviewItemId}`;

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
    artifact: { id: string; title: string };
    /** For staff only. */
    reviewItemId?: string;
  },
): Promise<void> {
  const { userId, kind, artifact, reviewItemId = null } = news;
  await trx
    .insertInto('notifications')
    .values({
      id: newId(),
      user_id: userId,
      kind,
      artifact_id: artifact.id,
      review_item_id: reviewItemId,
    })
    .execute();
  const { rows } = await sql<{ wanted: boolean }>`
    SELECT wants_email(${userId}, ${kind}) AS wanted`.execute(trx);
  if (!rows[0]?.wanted) return;
  await queueEmail(trx, box, {
    userId,
    template: kind,
    data: { title: artifact.title, link: `${appOrigin}${pathOf(artifact.id, reviewItemId)}` },
  });
}
