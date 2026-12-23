import { can, REVIEW_TARGET_MS, waitedMs } from '@studio/shared';
import { sql } from 'kysely';
import type { Database } from '../database.ts';
import { isComplete, isVerified, outcomesOn } from '../home/outcomes.ts';
import type { Identity } from '../request-context.ts';
import { staffNames } from '../review/messages.ts';
import { pausesWeekends } from '../review/target.ts';
import type { Analytics, AnalyticsFilter } from './insight.controller.ts';
import { lookedAfter } from './looked-after.ts';

const HOUR_MS = 3_600_000;

/** To a tenth of an hour. `null` when there is nothing to average. */
const averageHours = (waits: number[]): number | null =>
  waits.length === 0
    ? null
    : Math.round((waits.reduce((all, one) => all + one, 0) / waits.length / HOUR_MS) * 10) / 10;

interface ReviewRow {
  submitted_at: Date;
  first_response_at: Date | null;
  decided_by: string | null;
  decision: string | null;
  /** The student had sent it before, and changed it. */
  is_second_round: boolean;
  assignee_id: string | null;
  /** The Monday of the week in Rwanda with the first answer, if that is recent enough. */
  week: string | null;
}

/** Response times, output and coverage (FR-ANL-002 to 006). */
export class AnalyticsService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async read(
    identity: Identity,
    { cohort, course, weeks: weekCount }: AnalyticsFilter,
  ): Promise<Analytics> {
    return this.#database.as(identity, async (trx) => {
      const enrollments = await lookedAfter(trx, identity)
        .$if(cohort !== undefined, (query) => query.where('e.cohort_id', '=', cohort ?? ''))
        .$if(course !== undefined, (query) => query.where('c.code', '=', course ?? ''))
        .select('e.id')
        .execute();
      const ids = sql<string>`(SELECT unnest(${enrollments.map(({ id }) => id)}::uuid[]))`;
      const weekendsPaused = await pausesWeekends(trx);

      const { rows: mondays } = await sql<{ day: string }>`
        SELECT day::date::text AS day FROM generate_series(
          date_trunc('week', now() AT TIME ZONE 'Africa/Kigali') - ${weekCount - 1} * interval '7 days',
          date_trunc('week', now() AT TIME ZONE 'Africa/Kigali'), interval '7 days') AS day`.execute(
        trx,
      );
      const first = mondays[0]?.day ?? '';
      const { rows: reviews } = await sql<ReviewRow>`
        SELECT * FROM (
          SELECT i.submitted_at, i.first_response_at, i.decided_by, i.decision, i.assignee_id,
                 EXISTS (SELECT 1 FROM review_items b WHERE b.artifact_id = i.artifact_id
                           AND b.submitted_at < i.submitted_at
                           AND b.decision = 'revision_requested') AS is_second_round,
                 date_trunc('week', i.first_response_at AT TIME ZONE 'Africa/Kigali')::date::text
                   AS week
            FROM review_items i JOIN artifacts a ON a.id = i.artifact_id AND a.deleted_at IS NULL
           WHERE i.enrollment_id IN ${ids}) AS r
         WHERE r.decision IS NULL OR r.week >= ${first}`.execute(trx);
      const { rows: output } = await sql<{ words: number; files: number }>`
        SELECT (SELECT coalesce(sum(s.word_count), 0)::int FROM workbook_sections s
                  JOIN workbooks w ON w.id = s.workbook_id WHERE w.enrollment_id IN ${ids}) AS words,
               (SELECT count(*)::int FROM artifacts
                 WHERE enrollment_id IN ${ids} AND deleted_at IS NULL
                   AND status NOT IN ('uploading', 'quarantined')) AS files`.execute(trx);
      const outcomes = await outcomesOn(trx, ids).execute();

      const waitOf = ({ submitted_at, first_response_at }: ReviewRow) =>
        waitedMs(
          submitted_at.getTime(),
          (first_response_at ?? new Date()).getTime(),
          weekendsPaused,
        );
      const answered = reviews.filter(({ week }) => week !== null && week >= first);
      const byWeek = Map.groupBy(answered, ({ week }) => week ?? '');
      const decided = answered.filter(({ decision }) => decision !== null);
      const open = reviews.filter(({ decision }) => decision === null);

      const seesAll = can(identity.roles, 'review.assign');
      const staffIds = [
        ...new Set(
          reviews.flatMap(({ decided_by, assignee_id }) => decided_by ?? assignee_id ?? []),
        ),
      ].filter((id) => seesAll || id === identity.userId);
      const names = await staffNames(trx, staffIds);

      const byCourse = Map.groupBy(outcomes, ({ course: code }) => code);
      return {
        targetHours: REVIEW_TARGET_MS / HOUR_MS,
        weekendsPaused,
        averageHours: averageHours(answered.map(waitOf)),
        answered: answered.length,
        weeks: mondays.map(({ day }) => {
          const these = byWeek.get(day) ?? [];
          return {
            startsOn: day,
            averageHours: averageHours(these.map(waitOf)),
            answered: these.length,
          };
        }),
        waiting: open.length,
        words: output[0]?.words ?? 0,
        files: output[0]?.files ?? 0,
        courses: [...byCourse].map(([code, all]) => {
          const students = [...Map.groupBy(all, ({ enrollment_id }) => enrollment_id).values()];
          const required = all.filter((outcome) => outcome.required);
          return {
            code,
            title: all[0]?.course_title ?? code,
            students: students.length,
            completed: students.filter(isComplete).length,
            required: required.length,
            verified: required.filter(isVerified).length,
          };
        }),
        reviewers: staffIds
          .map((id) => {
            const own = decided.filter(({ decided_by }) => decided_by === id);
            return {
              id,
              fullName: names.get(id) ?? 'Former staff',
              averageHours: averageHours(own.map(waitOf)),
              waiting: open.filter(({ assignee_id }) => assignee_id === id).length,
              revisionsClosed: own.filter((one) => one.is_second_round).length,
              verified: own.filter(({ decision }) => decision === 'verified').length,
            };
          })
          .toSorted((one, other) => one.fullName.localeCompare(other.fullName)),
      };
    });
  }
}
