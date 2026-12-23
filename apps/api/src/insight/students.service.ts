import type { DB } from '@studio/db';
import type { CourseCode, OutcomeState, StudioSettings } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../database.ts';
import {
  isComplete,
  isVerified,
  milestonesOf,
  outcomesOn,
  type OutcomeRow,
} from '../home/outcomes.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { settingsIn } from '../settings/settings.ts';
import { staffNames } from '../review/messages.ts';
import { healthOf } from './health.ts';
import type { RosterStudent, StudentProfile } from './insight.controller.ts';
import { lookedAfter } from './looked-after.ts';

const HISTORY_LIMIT = 20;

/** Where the student has nothing to do before staff have answered. */
const WITH_STAFF: readonly OutcomeState[] = ['verified', 'under_review'];

const enrollmentsOf = (trx: Transaction<DB>, identity: Identity, userId?: string) =>
  lookedAfter(trx, identity)
    .innerJoin('users as u', 'u.id', 'e.user_id')
    .where('u.deleted_at', 'is', null)
    .where('u.status', '<>', 'deactivated')
    .$if(userId !== undefined, (query) => query.where('e.user_id', '=', userId ?? ''))
    .orderBy('u.full_name')
    .orderBy('u.id')
    .orderBy('c.sequence_no')
    .select([
      'e.id',
      'e.user_id',
      'u.full_name',
      'e.cohort_id',
      'h.name as cohort',
      sql<CourseCode>`c.code`.as('code'),
      'c.title',
      // Nobody can be late before the cohort begins.
      sql<Date>`greatest(e.created_at, h.starts_on::timestamptz)`.as('began_at'),
    ])
    .execute();
type EnrollmentRow = Awaited<ReturnType<typeof enrollmentsOf>>[number];

interface Work {
  enrollment_id: string;
  wrote_at: Date | null;
  to_check: number;
  sent_at: Date | null;
  waiting: number;
  requested_at: Date[];
}

/** What there is to know about the work on each enrollment, apart from its outcomes. */
async function workOn(trx: Transaction<DB>, ids: string[]): Promise<Map<string, Work>> {
  const { rows } = await sql<Work>`
    WITH writing AS (
      SELECT w.enrollment_id, max(s.updated_at) FILTER (WHERE s.word_count > 0) AS wrote_at,
             sum((SELECT count(*) FROM comments t
                   WHERE t.section_id = s.id AND t.parent_id IS NULL AND t.state = 'addressed'))::int
               AS to_check
        FROM workbooks w JOIN workbook_sections s ON s.workbook_id = w.id
       WHERE w.enrollment_id = ANY (${ids}) GROUP BY 1
    ), evidence AS (
      SELECT a.enrollment_id, max(v.created_at) AS sent_at,
             count(DISTINCT a.id) FILTER (WHERE a.status = 'under_review')::int AS waiting
        FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id
       WHERE a.enrollment_id = ANY (${ids}) AND a.deleted_at IS NULL GROUP BY 1
    ), requests AS (
      SELECT a.enrollment_id, array_agg(coalesce(
               (SELECT max(i.decided_at) FROM review_items i WHERE i.artifact_id = a.id),
               a.updated_at)) AS requested_at
        FROM artifacts a
       WHERE a.enrollment_id = ANY (${ids}) AND a.deleted_at IS NULL
         AND a.status = 'revision_needed' GROUP BY 1
    )
    SELECT e.id AS enrollment_id, wrote_at, coalesce(to_check, 0) AS to_check, sent_at,
           coalesce(waiting, 0) AS waiting, coalesce(requested_at, '{}') AS requested_at
      FROM unnest(${ids}::uuid[]) AS e (id)
      LEFT JOIN writing w ON w.enrollment_id = e.id
      LEFT JOIN evidence v ON v.enrollment_id = e.id
      LEFT JOIN requests r ON r.enrollment_id = e.id`.execute(trx);
  return new Map(rows.map((row) => [row.enrollment_id, row]));
}

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

const newest = (times: (Date | null | undefined)[]): Date | null =>
  times.reduce<Date | null>((best, time) => (time && (!best || time > best) ? time : best), null);

function studentFrom(
  enrollments: EnrollmentRow[],
  outcomes: ReadonlyMap<string, OutcomeRow[]>,
  work: ReadonlyMap<string, Work>,
  rules: StudioSettings['health'],
): RosterStudent[] {
  const [person] = enrollments;
  if (!person) return [];
  const works = enrollments.flatMap(({ id }) => work.get(id) ?? []);
  const own = enrollments.map(({ id }) => outcomes.get(id) ?? []);
  const wroteAt = newest(works.map((one) => one.wrote_at));
  const requestedAt = works.flatMap((one) => one.requested_at);
  const began = enrollments.map((one) => one.began_at);
  return [
    {
      id: person.user_id,
      fullName: person.full_name,
      cohorts: [...new Map(enrollments.map((one) => [one.cohort_id, one.cohort]))].map(
        ([id, name]) => ({ id, name }),
      ),
      ...healthOf(
        {
          activeAt: newest([wroteAt, ...works.map((one) => one.sent_at), ...began]) ?? new Date(),
          requestedAt,
          dueAt: own
            .flat()
            .flatMap(({ required, state, due_at }) =>
              required && due_at && !WITH_STAFF.includes(state) ? [due_at] : [],
            ),
          isDone: own.every(isComplete),
        },
        Date.now(),
        rules,
      ),
      openRequests: requestedAt.length,
      waitingForReview: sum(works.map((one) => one.waiting)),
      toCheck: sum(works.map((one) => one.to_check)),
      lastWroteAt: wroteAt?.toISOString() ?? null,
      courses: enrollments.map(({ id, code, title }, index) => {
        const required = (own[index] ?? []).filter((outcome) => outcome.required);
        return {
          enrollmentId: id,
          code,
          title,
          required: required.length,
          verified: required.filter(isVerified).length,
          milestones: milestonesOf(required),
        };
      }),
    },
  ];
}

const workbooksOn = (trx: Transaction<DB>, ids: string[]) =>
  trx
    .selectFrom('workbooks as w')
    .innerJoin('workbook_sections as s', 's.workbook_id', 'w.id')
    .innerJoin('modules as m', 'm.id', 'w.module_id')
    .innerJoin('course_versions as v', 'v.id', 'm.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .where('w.enrollment_id', 'in', ids)
    .groupBy(['w.id', 'm.id', 'c.id'])
    .orderBy('c.sequence_no')
    .orderBy('m.position')
    .select([
      'w.id',
      sql<CourseCode>`c.code`.as('course'),
      'm.title',
      'm.word_target',
      sql<number>`sum(s.word_count)::int`.as('words'),
      sql<Date>`max(s.updated_at)`.as('updated_at'),
      sql<number>`sum((SELECT count(*) FROM comments t WHERE t.section_id = s.id
        AND t.parent_id IS NULL AND t.state = 'addressed'))::int`.as('to_check'),
    ])
    .execute();

const draftsOn = (trx: Transaction<DB>, ids: string[]) =>
  trx
    .selectFrom('artifacts as a')
    .where('a.enrollment_id', 'in', ids)
    .where('a.deleted_at', 'is', null)
    .where('a.status', 'in', ['draft', 'peer_reviewed'])
    .orderBy('a.created_at', 'desc')
    .select(['a.id', 'a.title', 'a.peer_review_enabled'])
    .select(sql<boolean>`app_leads_enrollment(a.enrollment_id)`.as('may_open'))
    .execute();

const historyOn = (trx: Transaction<DB>, ids: string[]) =>
  trx
    .selectFrom('review_items as i')
    .innerJoin('artifacts as a', 'a.id', 'i.artifact_id')
    .where('i.enrollment_id', 'in', ids)
    .where('a.deleted_at', 'is', null)
    .orderBy('i.submitted_at', 'desc')
    .limit(HISTORY_LIMIT)
    .select(['i.id', 'a.title', 'i.version_no', 'i.submitted_at'])
    .select(['i.decided_at', 'i.decided_by', 'i.decision'])
    .execute();

/** The students somebody looks after, and how they are doing (FR-ANL-001, FR-MIL-003). */
export class StudentsService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity): Promise<RosterStudent[]> {
    return this.#database.as(identity, async (trx) =>
      this.#students(trx, await enrollmentsOf(trx, identity)),
    );
  }

  async #students(trx: Transaction<DB>, rows: EnrollmentRow[]): Promise<RosterStudent[]> {
    const ids = rows.map(({ id }) => id);
    const outcomes = await outcomesOn(trx, sql`(SELECT unnest(${ids}::uuid[]))`).execute();
    const byEnrollment = Map.groupBy(outcomes, ({ enrollment_id }) => enrollment_id);
    const work = await workOn(trx, ids);
    const { health } = await settingsIn(trx);
    return [...Map.groupBy(rows, ({ user_id }) => user_id).values()].flatMap((own) =>
      studentFrom(own, byEnrollment, work, health),
    );
  }

  async read(identity: Identity, userId: string): Promise<StudentProfile> {
    return this.#database.as(identity, async (trx) => {
      const rows = await enrollmentsOf(trx, identity, userId);
      const [student] = await this.#students(trx, rows);
      if (!student) throw new Problem('NOT_FOUND');
      const ids = rows.map(({ id }) => id);
      const outcomes = await outcomesOn(trx, sql`(SELECT unnest(${ids}::uuid[]))`).execute();
      const workbooks = await workbooksOn(trx, ids);
      const drafts = await draftsOn(trx, ids);
      const reviews = await historyOn(trx, ids);
      const names = await staffNames(
        trx,
        reviews.flatMap(({ decided_by }) => decided_by ?? []),
      );
      return {
        ...student,
        outcomes: outcomes.map(({ id, course, code, title, state }) => ({
          id,
          course,
          code,
          title,
          state,
        })),
        workbooks: workbooks.map((row) => ({
          id: row.id,
          course: row.course,
          title: row.title,
          wordCount: row.words,
          wordTarget: row.word_target,
          updatedAt: row.updated_at.toISOString(),
          toCheck: row.to_check,
        })),
        drafts: drafts.map((row) => ({
          id: row.id,
          title: row.title,
          isOpenToClassmates: row.peer_review_enabled,
        })),
        mayOpenDrafts: drafts.some(({ may_open }) => may_open),
        history: reviews
          .flatMap((row) => {
            const about = { reviewId: row.id, title: row.title, versionNo: row.version_no };
            const sent = {
              ...about,
              kind: 'sent' as const,
              at: row.submitted_at.toISOString(),
              by: null,
            };
            if (!row.decided_at) return [sent];
            return [
              {
                ...about,
                // The database only accepts these values.
                kind: row.decision as 'verified' | 'revision_requested',
                at: row.decided_at.toISOString(),
                by: names.get(row.decided_by ?? '') ?? 'Former staff',
              },
              sent,
            ];
          })
          .toSorted((one, other) => other.at.localeCompare(one.at))
          .slice(0, HISTORY_LIMIT),
      };
    });
  }
}
