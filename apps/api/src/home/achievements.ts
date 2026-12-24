import type { DB } from '@studio/db';
import { ACHIEVEMENTS, PICTURE_TYPES, type Achievement } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Engagement } from './home.controller.ts';
import { isComplete, isVerified, milestonesOf, type OutcomeRow } from './outcomes.ts';

type Earned = Engagement['achievements'];
type Moments = Engagement['moments'];

const FIRST_WORDS = 500;
const PHOTOS = 10;
const ROUNDS = 5;

const factsOf = async (trx: Transaction<DB>, userId: string) => {
  const { rows } = await sql<{
    words: number;
    photos: number;
    tables: number;
    published: boolean;
    rounds: number;
  }>`
    SELECT
      (SELECT coalesce(sum(s.word_count), 0)::int FROM workbook_sections s
         JOIN workbooks w ON w.id = s.workbook_id JOIN enrollments e ON e.id = w.enrollment_id
        WHERE e.user_id = ${userId}) AS words,
      count(*) FILTER (WHERE v.version_no = a.current_version
        AND v.file_type IN (${sql.join(PICTURE_TYPES)}))::int AS photos,
      count(*) FILTER (WHERE v.version_no = a.verified_version AND v.file_type = 'csv')::int
        AS tables,
      EXISTS (SELECT 1 FROM publications
               WHERE author_id = ${userId} AND published_at IS NOT NULL) AS published,
      -- A request to change something, and a newer version that answered it.
      (SELECT count(*)::int FROM review_items i JOIN artifacts b ON b.id = i.artifact_id
        WHERE b.owner_id = ${userId} AND i.decision = 'revision_requested'
          AND b.verified_version > i.version_no) AS rounds
    FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id AND v.state = 'ready'
    WHERE a.owner_id = ${userId} AND a.deleted_at IS NULL`.execute(trx);
  return rows[0] ?? { words: 0, photos: 0, tables: 0, published: false, rounds: 0 };
};

/** Keeps what has been earned since the last look (FR-ENG-002), and returns all there are. */
export async function earnAchievements(
  trx: Transaction<DB>,
  userId: string,
  outcomes: OutcomeRow[],
): Promise<Earned> {
  const { words, photos, tables, published, rounds } = await factsOf(trx, userId);
  const courses = [...Map.groupBy(outcomes, ({ course }) => course).values()];
  const isEarned: Record<Achievement, boolean> = {
    first_500_words: words >= FIRST_WORDS,
    first_verified_outcome: outcomes.some(isVerified),
    field_photographer: photos >= PHOTOS,
    data_wrangler: tables > 0,
    revision_champion: rounds >= ROUNDS,
    first_publication: published,
    course_complete: courses.some(isComplete),
  };
  const earned = ACHIEVEMENTS.filter((code) => isEarned[code]);
  if (earned.length > 0) {
    await trx
      .insertInto('achievements')
      .values(earned.map((code) => ({ user_id: userId, code })))
      .onConflict((conflict) => conflict.doNothing())
      .execute();
  }
  const kept = await trx
    .selectFrom('achievements')
    .where('user_id', '=', userId)
    .select(['code', 'earned_at'])
    .execute();
  return ACHIEVEMENTS.map((code) => ({
    code,
    earnedAt: kept.find((one) => one.code === code)?.earned_at.toISOString() ?? null,
  }));
}

/** What to celebrate (FR-ENG-003): everything reached that was not celebrated yet. */
export async function momentsOf(
  trx: Transaction<DB>,
  userId: string,
  outcomes: OutcomeRow[],
  achievements: Earned,
): Promise<Moments> {
  const byCourse = [...Map.groupBy(outcomes, ({ course }) => course)];
  const reached: Moments = [
    ...byCourse
      .filter(([, all]) => isComplete(all))
      .map(([course, all]) => ({
        key: `course:${course}`,
        kind: 'course' as const,
        name: all[0]?.course_title ?? course,
        course,
      })),
    ...byCourse.flatMap(([course, all]) =>
      milestonesOf(all)
        .filter(({ required, verified }) => required > 0 && verified === required)
        .map(({ name }) => ({
          key: `milestone:${course}:${name}`,
          kind: 'milestone' as const,
          name,
          course,
        })),
    ),
    ...outcomes.filter(isVerified).map(({ id, title, course }) => ({
      key: `outcome:${id}`,
      kind: 'outcome' as const,
      name: title,
      course,
    })),
    ...achievements
      .filter(({ earnedAt }) => earnedAt !== null)
      .map(({ code }) => ({
        key: `achievement:${code}`,
        kind: 'achievement' as const,
        name: code,
        course: null,
      })),
  ];
  const seen = await trx
    .selectFrom('celebrations')
    .where('user_id', '=', userId)
    .select('moment')
    .execute();
  const known = new Set(seen.map(({ moment }) => moment));
  return reached.filter(({ key }) => !known.has(key));
}

export async function seeMoments(
  trx: Transaction<DB>,
  userId: string,
  keys: string[],
): Promise<void> {
  if (keys.length === 0) return;
  await trx
    .insertInto('celebrations')
    .values(keys.map((moment) => ({ user_id: userId, moment })))
    .onConflict((conflict) => conflict.doNothing())
    .execute();
}
