import type { DB } from '@studio/db';
import {
  can,
  limitsAt,
  standingOf,
  statusAfter,
  targetMs,
  waitedMs,
  type ArtifactStatus,
  type CourseCode,
  type StudioSettings,
} from '@studio/shared';
import { sql, type ExpressionBuilder, type Transaction } from 'kysely';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import { writeAudit } from '../audit.ts';
import { notify } from '../notifications/notify.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { rubricFrom } from '../rubric.ts';
import { settingsIn } from '../settings/settings.ts';
import { addMessage, messagesAbout, staffNames, type ReviewParts } from './messages.ts';
import type {
  Batch,
  BatchResult,
  Decision,
  Queue,
  QueueQuery,
  Review,
  ReviewStaff,
} from './review.controller.ts';

const QUEUE_LIMIT = 100;

/** What the queue holds. Only this, as counting thousands with all their details takes long. */
const itemsOf = (trx: Transaction<DB>) =>
  trx
    .selectFrom('review_items as i')
    .innerJoin('artifacts as a', 'a.id', 'i.artifact_id')
    .innerJoin('enrollments as e', 'e.id', 'i.enrollment_id')
    // Somebody from outside the cohort cannot read it. Practice cohorts never count.
    .leftJoin('cohorts as h', 'h.id', 'e.cohort_id')
    .where('a.deleted_at', 'is', null)
    .where(sql<boolean>`h.is_sandbox IS NOT TRUE`);

/** The module of a piece of evidence `a`: the first one that it has an outcome of. */
const moduleOf = (eb: ExpressionBuilder<DB & { a: DB['artifacts'] }, 'a'>) =>
  eb
    .selectFrom('evidence_links as l')
    .innerJoin('outcomes as o', 'o.id', 'l.outcome_id')
    .innerJoin('modules as m', 'm.id', 'o.module_id')
    .whereRef('l.artifact_id', '=', 'a.id')
    .orderBy('m.position')
    .limit(1);

const COLUMNS = [
  'i.id',
  'i.artifact_id',
  'i.version_no',
  'i.note',
  'i.assignee_id',
  'i.submitted_at',
  'i.first_response_at',
  'i.decided_at',
  'a.title',
  'a.status',
  'u.id as student_id',
  'u.full_name',
  'c.code',
  'c.title as course_title',
  'm.id as module_id',
  'm.position',
  'm.title as module_title',
] as const;

const withOutcomes = (trx: Transaction<DB>) =>
  itemsOf(trx)
    .innerJoin('users as u', 'u.id', 'e.user_id')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .innerJoinLateral(
      (eb) => moduleOf(eb).select(['m.id', 'm.position', 'm.title']).as('m'),
      (join) => join.onTrue(),
    )
    .select((eb) => [
      ...COLUMNS,
      jsonArrayFrom(
        eb
          .selectFrom('evidence_links as l')
          .innerJoin('outcomes as o', 'o.id', 'l.outcome_id')
          .whereRef('l.artifact_id', '=', 'a.id')
          .orderBy('o.code')
          .select(['o.code', 'o.title']),
      ).as('outcomes'),
    ]);
type ItemRow = Awaited<ReturnType<ReturnType<typeof withOutcomes>['execute']>>[number];

const itemFrom = (
  row: ItemRow,
  target: StudioSettings['review'],
  names: ReadonlyMap<string, string>,
): Queue['items'][number] => {
  const until = (row.first_response_at ?? new Date()).getTime();
  const waited = waitedMs(row.submitted_at.getTime(), until, target.pauseWeekends);
  return {
    id: row.id,
    student: { id: row.student_id, fullName: row.full_name },
    title: row.title,
    // The database only accepts these values.
    status: row.status as ArtifactStatus,
    courseCode: row.code as CourseCode,
    courseTitle: row.course_title,
    module: { id: row.module_id, position: row.position, title: row.module_title },
    outcomes: row.outcomes,
    versionNo: row.version_no,
    submittedAt: row.submitted_at.toISOString(),
    answeredAt: row.first_response_at?.toISOString() ?? null,
    standing: standingOf(waited, target),
    minutesLeft: Math.floor((targetMs(target) - waited) / 60_000),
    assignee: row.assignee_id
      ? { id: row.assignee_id, fullName: names.get(row.assignee_id) ?? 'Former staff' }
      : null,
  };
};

/** The queue, and what staff decide in it (FR-REV-001 to 007). */
export class ReviewService {
  readonly #parts: ReviewParts;

  constructor(parts: ReviewParts) {
    this.#parts = parts;
  }

  async queue(identity: Identity, query: QueueQuery): Promise<Queue> {
    return this.#parts.database.as(identity, async (trx) => {
      const target = (await settingsIn(trx)).review;
      const { atRisk, late } = limitsAt(Date.now(), target);
      const filtered = itemsOf(trx)
        .where('i.decided_at', query.state === 'decided' ? 'is not' : 'is', null)
        .$if(query.state === 'waiting', (q) => q.where('i.first_response_at', 'is', null))
        .$if(query.state === 'answered', (q) => q.where('i.first_response_at', 'is not', null))
        .$if(query.whose === 'mine', (q) => q.where('i.assignee_id', '=', identity.userId))
        .$if(query.course !== undefined, (q) =>
          q.where('e.course_version_id', 'in', (eb) =>
            eb
              .selectFrom('course_versions as v')
              .innerJoin('courses as c', 'c.id', 'v.course_id')
              .where('c.code', '=', query.course ?? '')
              .select('v.id'),
          ),
        )
        .$if(query.module !== undefined, (q) =>
          q.where((eb) => eb(moduleOf(eb).select('m.id'), '=', query.module ?? '')),
        )
        .$if(Boolean(query.student), (q) =>
          q.where('e.user_id', 'in', (eb) =>
            eb
              .selectFrom('users as u')
              .where(sql<boolean>`strpos(lower(u.full_name), lower(${query.student})) > 0`)
              .select('u.id'),
          ),
        )
        // Once somebody has answered, nobody waits any more.
        .$if(query.standing !== undefined, (q) => q.where('i.first_response_at', 'is', null))
        .$if(query.standing === 'late', (q) => q.where('i.submitted_at', '<', new Date(late)))
        .$if(query.standing === 'at_risk', (q) =>
          q
            .where('i.submitted_at', '<=', new Date(atRisk))
            .where('i.submitted_at', '>=', new Date(late)),
        );
      const page = await filtered
        .select('i.id')
        .select(sql<string>`count(*) OVER ()`.as('found'))
        .$if(query.sort === 'student', (q) =>
          q.orderBy((eb) =>
            eb.selectFrom('users as u').whereRef('u.id', '=', 'e.user_id').select('u.full_name'),
          ),
        )
        .orderBy('i.submitted_at', query.sort === 'newest' ? 'desc' : 'asc')
        .orderBy('i.id')
        .limit(QUEUE_LIMIT)
        .execute();
      const ids = page.map(({ id }) => id);
      const rows = ids.length > 0 ? await withOutcomes(trx).where('i.id', 'in', ids).execute() : [];
      const byId = new Map(rows.map((row) => [row.id, row]));
      const names = await staffNames(
        trx,
        rows.map(({ assignee_id }) => assignee_id),
      );
      const open = await itemsOf(trx)
        .where('i.decided_at', 'is', null)
        .select((eb) => [
          eb.cast<number>(eb.fn.countAll(), 'integer').as('all'),
          eb
            .cast<number>(
              eb.fn.countAll().filterWhere('i.assignee_id', '=', identity.userId),
              'integer',
            )
            .as('mine'),
        ])
        .executeTakeFirstOrThrow();
      return {
        items: ids.flatMap((id) => {
          const row = byId.get(id);
          return row ? [itemFrom(row, target, names)] : [];
        }),
        found: Number(page[0]?.found ?? 0),
        open,
        weekendsCount: !target.pauseWeekends,
      };
    });
  }

  async read(identity: Identity, id: string): Promise<Review> {
    const { row, ...rest } = await this.#parts.database.as(identity, async (trx) => {
      const found = await withOutcomes(trx).where('i.id', '=', id).executeTakeFirst();
      if (!found) throw new Problem('NOT_FOUND');
      const names = await staffNames(trx, [found.assignee_id]);
      const messages = await messagesAbout(trx, identity.userId, [found.artifact_id]);
      const criteria = await trx
        .selectFrom('evidence_links as l')
        .innerJoin('outcomes as o', 'o.id', 'l.outcome_id')
        .where('l.artifact_id', '=', found.artifact_id)
        .orderBy('o.code')
        .select(['o.description', 'o.rubric'])
        .execute();
      return {
        criteria: criteria.map(({ description, rubric }) => ({
          description,
          rubric: rubricFrom(rubric),
        })),
        row: found,
        item: itemFrom(found, (await settingsIn(trx)).review, names),
        messages: messages.get(found.artifact_id) ?? [],
        mayAssign: await this.#mayAssign(trx, identity, id),
      };
    });
    return {
      ...rest.item,
      note: row.note,
      decidedAt: row.decided_at?.toISOString() ?? null,
      messages: rest.messages,
      criteria: rest.criteria,
      mayAssign: rest.mayAssign && row.decided_at === null,
      artifact: await this.#parts.evidence.read(identity, row.artifact_id),
    };
  }

  async decide(
    identity: Identity,
    id: string,
    { action, versionNo, message }: Decision,
    address: string | undefined,
  ): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const item = await this.#open(trx, id);
      if (item.owner_id === identity.userId) {
        throw new Problem('FORBIDDEN', { detail: 'You cannot decide about your own work' });
      }
      if (item.version_no !== versionNo) {
        throw new Problem('CONFLICT_REVISION', {
          detail: 'The student sent a newer file. Look at it first',
        });
      }
      const status = statusAfter(item.status as ArtifactStatus, action);
      if (!status) throw new Problem('CONFLICT_REVISION');
      if (message) {
        await addMessage(trx, {
          artifactId: item.artifact_id,
          authorId: identity.userId,
          body: message,
          kind: action === 'request_revision' ? 'revision_prompt' : 'comment',
        });
      }
      const answeredNow = item.first_response_at === null;
      if (action === 'feedback') {
        if (answeredNow) {
          await trx
            .updateTable('review_items')
            .set({ first_response_at: sql<Date>`now()` })
            .where('id', '=', id)
            .execute();
        }
      } else {
        await trx
          .updateTable('artifacts')
          .set({ status, ...(action === 'verify' && { verified_version: versionNo }) })
          .where('id', '=', item.artifact_id)
          .execute();
        await trx
          .updateTable('review_items')
          .set({
            ...(answeredNow && { first_response_at: sql<Date>`now()` }),
            decided_at: sql<Date>`now()`,
            decided_by: identity.userId,
            decision: action === 'verify' ? 'verified' : 'revision_requested',
          })
          .where('id', '=', id)
          .execute();
        await writeAudit(trx, {
          action: action === 'verify' ? 'review.verified' : 'review.revision_requested',
          actorId: identity.userId,
          target: { type: 'artifact', id: item.artifact_id },
          detail: { reviewItemId: id, versionNo },
          address,
        });
      }
      if (action === 'verify') {
        await trx
          .updateTable('comments')
          .set({ state: 'resolved' })
          .where('artifact_id', '=', item.artifact_id)
          .where('kind', '=', 'revision_prompt')
          .where('state', '<>', 'resolved')
          .execute();
      }
      await notify(trx, this.#parts, {
        userId: item.owner_id,
        kind: (
          {
            verify: 'evidence_verified',
            request_revision: 'revision_requested',
            feedback: 'new_feedback',
          } as const
        )[action],
        title: item.title,
        about: { artifactId: item.artifact_id },
      });
    });
  }

  /** One after the other, each on its own, so that one refusal does not undo the rest. */
  async decideAll(
    identity: Identity,
    { items, ...answer }: Batch,
    address: string | undefined,
  ): Promise<BatchResult> {
    const refused: BatchResult['refused'] = [];
    for (const { id, versionNo } of items) {
      try {
        await this.decide(identity, id, { ...answer, versionNo }, address);
      } catch (error) {
        if (!(error instanceof Problem)) throw error;
        refused.push({ id, reason: error.message });
      }
    }
    return { refused };
  }

  async assign(
    identity: Identity,
    id: string,
    assigneeId: string | null,
    address: string | undefined,
  ): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const item = await this.#open(trx, id);
      if (!(await this.#mayAssign(trx, identity, id))) throw new Problem('FORBIDDEN');
      if (item.assignee_id === assigneeId) return;
      if (assigneeId !== null) {
        const staff = await this.#staff(trx);
        if (!staff.some((one) => one.id === assigneeId) || assigneeId === item.owner_id) {
          throw new Problem('NOT_FOUND');
        }
      }
      await trx
        .updateTable('review_items')
        .set({ assignee_id: assigneeId })
        .where('id', '=', id)
        .execute();
      await writeAudit(trx, {
        action: 'review.assigned',
        actorId: identity.userId,
        target: { type: 'review_item', id },
        detail: { from: item.assignee_id, to: assigneeId },
        address,
      });
      if (assigneeId !== null && assigneeId !== identity.userId) {
        await notify(trx, this.#parts, {
          userId: assigneeId,
          kind: 'review_assigned',
          title: item.title,
          about: { artifactId: item.artifact_id, reviewItemId: id },
        });
      }
    });
  }

  async staff(identity: Identity): Promise<ReviewStaff['staff']> {
    return this.#parts.database.as(identity, (trx) => this.#staff(trx));
  }

  async #staff(trx: Transaction<DB>): Promise<ReviewStaff['staff']> {
    const { rows } = await sql<{ id: string; full_name: string; open_reviews: number }>`
      SELECT id, full_name, open_reviews FROM review_staff()`.execute(trx);
    return rows.map((row) => ({
      id: row.id,
      fullName: row.full_name,
      openReviews: row.open_reviews,
    }));
  }

  /** Two people can press at the same moment, so the second one waits and is told. */
  async #open(trx: Transaction<DB>, id: string) {
    const item = await trx
      .selectFrom('review_items as i')
      .innerJoin('artifacts as a', 'a.id', 'i.artifact_id')
      .where('i.id', '=', id)
      .where('a.deleted_at', 'is', null)
      .select([
        'i.artifact_id',
        'i.version_no',
        'i.assignee_id',
        'i.first_response_at',
        'i.decided_at',
        'a.owner_id',
        'a.title',
        'a.status',
      ])
      .forUpdate('i')
      .executeTakeFirst();
    if (!item) throw new Problem('NOT_FOUND');
    if (item.decided_at !== null) {
      throw new Problem('CONFLICT_REVISION', { detail: 'Somebody has already decided about this' });
    }
    return item;
  }

  /** A course lead hands out the reviews of their own cohorts. */
  async #mayAssign(trx: Transaction<DB>, identity: Identity, id: string): Promise<boolean> {
    if (!can(identity.roles, 'review.assign')) return false;
    if (identity.roles.includes('admin')) return true;
    const lead = await trx
      .selectFrom('review_items as i')
      .innerJoin('enrollments as e', 'e.id', 'i.enrollment_id')
      .innerJoin('staff_cohorts as sc', 'sc.cohort_id', 'e.cohort_id')
      .where('i.id', '=', id)
      .where('sc.staff_id', '=', identity.userId)
      .where('sc.role', '=', 'course_lead')
      .select('i.id')
      .executeTakeFirst();
    return lead !== undefined;
  }
}
