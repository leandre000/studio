import type { DB } from '@studio/db';
import { waitedMs } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { Uploads } from '../evidence/uploads.ts';
import { isComplete, isVerified, outcomesOn } from '../home/outcomes.ts';
import { newId } from '../ids.ts';
import { lookedAfter } from '../insight/looked-after.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { settingsIn } from '../settings/settings.ts';
import { reportCsv, reportPdf, type ReportRow } from './report-files.ts';
import type {
  ReleasedReports,
  ReportFiles,
  ReportList,
  WantedReport,
} from './reports.controller.ts';

const HOUR_MS = 3_600_000;

/** Totals for funders and accreditation (FR-PUB-007). */
export class ReportsService {
  readonly #database: Database;
  readonly #uploads: Uploads;

  constructor(database: Database, uploads: Uploads) {
    this.#database = database;
    this.#uploads = uploads;
  }

  async list(identity: Identity): Promise<ReportList> {
    return this.#database.as(identity, async (trx) => {
      const reports = await reportsIn(trx).execute();
      if (!identity.roles.includes('admin')) {
        return {
          reports: reports.map((row) => ({ ...reportOf(row), releasedTo: [] })),
          funders: [],
        };
      }
      const releases = await trx
        .selectFrom('report_releases as r')
        .innerJoin('users as u', 'u.id', 'r.funder_id')
        .where('r.revoked_at', 'is', null)
        .orderBy('u.full_name')
        .select(['r.report_id', 'u.id', 'u.full_name'])
        .execute();
      const funders = await fundersIn(trx).execute();
      return {
        reports: reports.map((row) => ({
          ...reportOf(row),
          releasedTo: releases
            .filter(({ report_id }) => report_id === row.id)
            .map(({ id, full_name }) => ({ id, fullName: full_name })),
        })),
        funders: funders.map(({ id, full_name }) => ({ id, fullName: full_name })),
      };
    });
  }

  /** Made while somebody waits: it takes about a second. */
  async make(
    identity: Identity,
    wanted: WantedReport,
    address: string | undefined,
  ): Promise<string> {
    const { storage } = this.#uploads;
    if (!storage) throw new Problem('FEATURE_DISABLED');
    const { rows, cohort } = await this.#database.as(identity, async (trx) => ({
      cohort: await cohortFor(trx, identity, wanted.cohortId),
      rows: await figuresOf(trx, identity, wanted),
    }));
    const about = { ...wanted, cohort };
    const id = newId();
    const pdfKey = `reports/${id}.pdf`;
    const csvKey = `reports/${id}.csv`;
    await Promise.all([
      storage.write(pdfKey, await reportPdf(about, rows), 'application/pdf'),
      storage.write(csvKey, Buffer.from(reportCsv(rows)), 'text/csv'),
    ]);
    await this.#database.as(identity, async (trx) => {
      await trx
        .insertInto('reports')
        .values({
          id,
          title: wanted.title,
          cohort_id: wanted.cohortId,
          starts_on: wanted.startsOn,
          ends_on: wanted.endsOn,
          created_by: identity.userId,
          pdf_key: pdfKey,
          csv_key: csvKey,
        })
        .execute();
      await log(trx, identity, 'report.created', id, address);
    });
    return id;
  }

  async released(identity: Identity): Promise<ReleasedReports> {
    const rows = await this.#database.as(identity, (trx) =>
      reportsIn(trx)
        .innerJoin('report_releases as x', 'x.report_id', 'r.id')
        .where('x.funder_id', '=', identity.userId)
        .where('x.revoked_at', 'is', null)
        .execute(),
    );
    return { reports: rows.map(reportOf) };
  }

  async files(identity: Identity, id: string, address: string | undefined): Promise<ReportFiles> {
    const report = await this.#database.as(identity, async (trx) => {
      const found = await trx
        .selectFrom('reports')
        .where('id', '=', id)
        .select(['title', 'pdf_key', 'csv_key'])
        .executeTakeFirst();
      if (!found) throw new Problem('NOT_FOUND');
      await log(trx, identity, 'report.downloaded', id, address);
      return found;
    });
    const file = (storage_key: string, file_type: string) =>
      this.#uploads.downloadLink({ storage_key, file_name: `${report.title}.`, file_type });
    const [pdf, csv] = await Promise.all([
      file(report.pdf_key, 'pdf'),
      file(report.csv_key, 'csv'),
    ]);
    return { pdf, csv };
  }

  async release(
    identity: Identity,
    id: string,
    funderId: string,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const report = await trx
        .selectFrom('reports')
        .where('id', '=', id)
        .select('id')
        .executeTakeFirst();
      const funder = await fundersIn(trx).where('u.id', '=', funderId).executeTakeFirst();
      if (!report || !funder) throw new Problem('NOT_FOUND');
      await trx
        .insertInto('report_releases')
        .values({ report_id: id, funder_id: funderId, released_by: identity.userId })
        .onConflict((conflict) =>
          conflict.columns(['report_id', 'funder_id']).doUpdateSet({
            released_by: identity.userId,
            released_at: sql<Date>`now()`,
            revoked_at: null,
          }),
        )
        .execute();
      await log(trx, identity, 'report.released', id, address, { funderId });
    });
  }

  async withdraw(
    identity: Identity,
    id: string,
    funderId: string,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { numUpdatedRows } = await trx
        .updateTable('report_releases')
        .set({ revoked_at: sql<Date>`now()` })
        .where('report_id', '=', id)
        .where('funder_id', '=', funderId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (numUpdatedRows === 0n) throw new Problem('NOT_FOUND');
      await log(trx, identity, 'report.withdrawn', id, address, { funderId });
    });
  }
}

const log = (
  trx: Transaction<DB>,
  { userId }: Identity,
  action: string,
  id: string,
  address: string | undefined,
  detail: Record<string, string> = {},
) =>
  writeAudit(trx, {
    action,
    actorId: userId,
    target: { type: 'report', id },
    detail,
    address,
  });

const fundersIn = (trx: Transaction<DB>) =>
  trx
    .selectFrom('users as u')
    .innerJoin('user_roles as x', 'x.user_id', 'u.id')
    .where('x.role', '=', 'funder')
    .where('u.status', '=', 'active')
    .where('u.deleted_at', 'is', null)
    .orderBy('u.full_name')
    .select(['u.id', 'u.full_name']);

/** Those that this person may see, the newest first. A funder sees no name of a cohort. */
const reportsIn = (trx: Transaction<DB>) =>
  trx
    .selectFrom('reports as r')
    .leftJoin('cohorts as h', 'h.id', 'r.cohort_id')
    .orderBy('r.created_at', 'desc')
    .limit(200)
    .select(['r.id', 'r.title', 'r.created_at', 'h.name as cohort'])
    .select([
      sql<string>`r.starts_on::text`.as('starts_on'),
      sql<string>`r.ends_on::text`.as('ends_on'),
    ]);

const reportOf = (row: {
  id: string;
  title: string;
  created_at: Date;
  cohort: string | null;
  starts_on: string;
  ends_on: string;
}) => ({
  id: row.id,
  title: row.title,
  cohort: row.cohort,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  createdAt: row.created_at.toISOString(),
});

/** The name of the cohort. Course leads name one that they lead. */
async function cohortFor(
  trx: Transaction<DB>,
  identity: Identity,
  cohortId: string | null,
): Promise<string | null> {
  const isAdmin = identity.roles.includes('admin');
  if (cohortId === null) {
    if (isAdmin) return null;
    throw new Problem('VALIDATION_FAILED', {
      errors: [{ field: 'body.cohortId', message: 'Choose one of your cohorts' }],
    });
  }
  const cohort = await trx
    .selectFrom('cohorts as h')
    .where('h.id', '=', cohortId)
    .where('h.is_sandbox', '=', false)
    .$if(!isAdmin, (query) =>
      query.where((eb) =>
        eb.exists(
          eb
            .selectFrom('staff_cohorts as sc')
            .whereRef('sc.cohort_id', '=', 'h.id')
            .where('sc.staff_id', '=', identity.userId)
            .where('sc.role', '=', 'course_lead'),
        ),
      ),
    )
    .select('h.name')
    .executeTakeFirst();
  if (!cohort) throw new Problem('NOT_FOUND');
  return cohort.name;
}

/** One row for each course of each cohort. */
async function figuresOf(
  trx: Transaction<DB>,
  identity: Identity,
  { cohortId, startsOn, endsOn }: WantedReport,
): Promise<ReportRow[]> {
  const people = await lookedAfter(trx, identity)
    .$if(cohortId !== null, (query) => query.where('e.cohort_id', '=', cohortId ?? ''))
    .orderBy('h.starts_on')
    .orderBy('h.name')
    .orderBy('c.sequence_no')
    .select(['e.id', 'h.name as cohort', 'c.code', 'c.title'])
    .execute();
  const ids = sql<string>`(SELECT unnest(${people.map(({ id }) => id)}::uuid[]))`;
  const inPeriod = (column: string) =>
    sql`(${sql.ref(column)} AT TIME ZONE 'Africa/Kigali')::date BETWEEN ${startsOn} AND ${endsOn}`;
  const outcomes = Map.groupBy(
    await outcomesOn(trx, ids).execute(),
    ({ enrollment_id }) => enrollment_id,
  );
  const { rows: reviews } = await sql<{
    enrollment_id: string;
    submitted_at: Date;
    first_response_at: Date;
    is_verified: boolean;
    is_first_try: boolean;
  }>`
    SELECT i.enrollment_id, i.submitted_at, i.first_response_at,
           coalesce(i.decision = 'verified', false) AS is_verified,
           NOT EXISTS (SELECT 1 FROM review_items b WHERE b.artifact_id = i.artifact_id
                         AND b.submitted_at < i.submitted_at
                         AND b.decision = 'revision_requested') AS is_first_try
      FROM review_items i
     WHERE i.enrollment_id IN ${ids} AND ${inPeriod('i.first_response_at')}`.execute(trx);
  const { rows: papers } = await sql<{ enrollment_id: string }>`
    SELECT enrollment_id FROM publications p
     WHERE p.status = 'published' AND p.enrollment_id IN ${ids}
       AND ${inPeriod('p.published_at')}`.execute(trx);
  const { pauseWeekends } = (await settingsIn(trx)).review;

  return [...Map.groupBy(people, ({ cohort, code }) => `${cohort}\n${code}`).values()].flatMap(
    (some) => {
      const [first] = some;
      if (!first) return [];
      const here = new Set(some.map(({ id }) => id));
      const theirs = some.map(({ id }) => outcomes.get(id) ?? []);
      const required = theirs.flat().filter((outcome) => outcome.required);
      const answered = reviews.filter(({ enrollment_id }) => here.has(enrollment_id));
      const verified = answered.filter(({ is_verified }) => is_verified);
      const waited = answered.reduce(
        (all, { submitted_at, first_response_at }) =>
          all + waitedMs(submitted_at.getTime(), first_response_at.getTime(), pauseWeekends),
        0,
      );
      return [
        {
          cohort: first.cohort,
          course: `${first.code} ${first.title}`,
          trainees: some.length,
          finished: theirs.filter(isComplete).length,
          outcomes: required.length,
          outcomesVerified: required.filter(isVerified).length,
          reviewsAnswered: answered.length,
          evidenceVerified: verified.length,
          verifiedFirstTime: verified.filter(({ is_first_try }) => is_first_try).length,
          averageHours:
            answered.length === 0
              ? null
              : Math.round((waited / answered.length / HOUR_MS) * 10) / 10,
          papersPublished: papers.filter(({ enrollment_id }) => here.has(enrollment_id)).length,
        },
      ];
    },
  );
}
