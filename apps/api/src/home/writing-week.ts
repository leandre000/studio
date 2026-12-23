import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';

/** The Monday of the week going on in Rwanda. */
export const THIS_WEEK = sql<Date>`date_trunc('week', now() AT TIME ZONE 'Africa/Kigali')::date`;

/** Adds to this week's ring. Taking words out again takes them off the ring. */
export async function countWords(
  trx: Transaction<DB>,
  userId: string,
  change: number,
): Promise<void> {
  if (change === 0) return;
  await sql`
    INSERT INTO engagement_weeks AS w (user_id, week_start, words)
    VALUES (${userId}, ${THIS_WEEK}, greatest(0, ${change}::int))
    ON CONFLICT (user_id, week_start)
    DO UPDATE SET words = greatest(0, w.words + ${change}::int)`.execute(trx);
}

/** One sign of typing. Ten minutes of writing, without a long break, make a session. */
export async function countTime(trx: Transaction<DB>, userId: string): Promise<void> {
  await sql`
    INSERT INTO engagement_weeks AS w (user_id, week_start, last_active_at)
    VALUES (${userId}, ${THIS_WEEK}, now())
    ON CONFLICT (user_id, week_start) DO UPDATE SET
      last_active_at = now(),
      (session_seconds, sessions) = (
        SELECT total, w.sessions + (before < 600 AND total >= 600)::int
          FROM (SELECT before, before + CASE
                  WHEN w.last_active_at >= now() - interval '5 minutes'
                  THEN round(extract(epoch FROM now() - w.last_active_at))::int ELSE 0 END AS total
                  FROM (SELECT CASE WHEN w.last_active_at >= now() - interval '30 minutes'
                                    THEN w.session_seconds ELSE 0 END AS before) AS kept) AS session)
  `.execute(trx);
}
