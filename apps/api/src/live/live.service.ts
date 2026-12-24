import type { DB } from '@studio/db';
import { MAX_FRAME_BYTES } from '@studio/shared';
import { sql, type Transaction, type UpdateObject } from 'kysely';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { WorkbookService } from '../workbook/workbook.service.ts';
import type { LiveSession } from './host.controller.ts';
import {
  currentExercise,
  exercisesOf,
  expectLive,
  filesOf,
  sessionsFor,
  slidesOf,
  type LiveParts,
} from './host.service.ts';
import type { Answer, LiveView } from './live.controller.ts';

/** Being here is written down this often, not with every question. */
const SEEN_EVERY_SECONDS = 15;

/** The part of a student. What the class screen shows is up to the host, and needs their yes. */
export class LiveService {
  readonly #parts: LiveParts;
  readonly #workbooks: WorkbookService;

  constructor(parts: LiveParts, workbooks: WorkbookService) {
    this.#parts = parts;
    this.#workbooks = workbooks;
  }

  async #as<T>(identity: Identity, work: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
    expectLive(this.#parts);
    return this.#parts.database.as(identity, work);
  }

  async list(identity: Identity): Promise<LiveSession[]> {
    if (!this.#parts.enabled) return [];
    const found = await this.#as(identity, (trx) => sessionsFor(trx));
    return found.map(({ row: _row, ...session }) => session);
  }

  async read(identity: Identity, id: string): Promise<LiveView> {
    return this.#as(identity, async (trx) => {
      const [found] = await sessionsFor(trx, id);
      if (!found) throw new Problem('NOT_FOUND');
      const { row, ...session } = found;
      const me = await trx
        .selectFrom('live_participants')
        .where('session_id', '=', id)
        .where('user_id', '=', identity.userId)
        .where('left_at', 'is', null)
        .selectAll()
        .select(
          sql<boolean>`seen_at < now() - make_interval(secs => ${SEEN_EVERY_SECONDS})`.as('stale'),
        )
        .executeTakeFirst();
      if (me?.stale && row.status === 'live') {
        await this.#mine(trx, identity, id, { seen_at: sql<Date>`now()` });
      }
      const files = await filesOf(trx, id);
      const exercises = await exercisesOf(trx, id, files);
      const exercise = currentExercise(exercises);
      return {
        session,
        me: me
          ? {
              number: me.number,
              sharing: me.sharing,
              showsName: me.show_name,
              shown: me.sharing && row.spotlight_user_id === identity.userId,
            }
          : null,
        slides: row.status === 'live' && row.mode === 'presentation' ? slidesOf(row, files) : null,
        files,
        exercise: exercise
          ? {
              ...exercise,
              answer: await this.#answerTo(trx, identity.userId, exercise.id),
              done: await this.#isDone(trx, identity.userId, exercise.id),
            }
          : null,
      };
    });
  }

  async #isDone(trx: Transaction<DB>, userId: string, exerciseId: string): Promise<boolean> {
    const row = await trx
      .selectFrom('exercise_responses')
      .where('exercise_id', '=', exerciseId)
      .where('user_id', '=', userId)
      .select('done_at')
      .executeTakeFirst();
    return row?.done_at instanceof Date;
  }

  async #answerTo(trx: Transaction<DB>, userId: string, exerciseId: string) {
    const row = await trx
      .selectFrom('exercise_responses as r')
      .innerJoin('workbook_sections as s', 's.id', 'r.section_id')
      .where('r.exercise_id', '=', exerciseId)
      .where('r.user_id', '=', userId)
      .select(['s.id', 's.workbook_id'])
      .executeTakeFirst();
    return row ? { workbookId: row.workbook_id, sectionId: row.id } : null;
  }

  async join(identity: Identity, id: string): Promise<void> {
    await this.#as(identity, async (trx) => {
      const { rows } = await sql<{ joined: boolean }>`
        SELECT join_live_session(${id}) AS joined`.execute(trx);
      if (rows[0]?.joined) return;
      const session = await trx
        .selectFrom('live_sessions')
        .where('id', '=', id)
        .select('status')
        .executeTakeFirst();
      // Staff see sessions too, and have nothing to join.
      throw new Problem(session && session.status !== 'live' ? 'LIVE_NOT_ACTIVE' : 'NOT_FOUND');
    });
  }

  async leave(identity: Identity, id: string): Promise<void> {
    await this.#as(identity, (trx) =>
      this.#mine(trx, identity, id, { sharing: false, left_at: sql<Date>`now()` }),
    );
  }

  async share(identity: Identity, id: string, showName: boolean): Promise<void> {
    await this.#as(identity, async (trx) => {
      const isHere = await this.#mine(trx, identity, id, {
        sharing: true,
        show_name: showName,
        share_consent_at: sql<Date>`now()`,
      });
      if (!isHere) throw new Problem('LIVE_NOT_ACTIVE');
    });
  }

  /** The database takes the writing off the class screen in the same step. */
  async stop(identity: Identity, id: string): Promise<void> {
    await this.#as(identity, (trx) => this.#mine(trx, identity, id, { sharing: false }));
  }

  /** Changes the person's own row while the session is live. False when there is none. */
  async #mine(
    trx: Transaction<DB>,
    identity: Identity,
    sessionId: string,
    change: UpdateObject<DB, 'live_participants'>,
  ): Promise<boolean> {
    const { numUpdatedRows } = await trx
      .updateTable('live_participants')
      .set(change)
      .where('session_id', '=', sessionId)
      .where('user_id', '=', identity.userId)
      .where('left_at', 'is', null)
      .executeTakeFirst();
    return numUpdatedRows > 0n;
  }

  async state(identity: Identity, id: string, contentMd: string): Promise<void> {
    if (Buffer.byteLength(contentMd) > MAX_FRAME_BYTES) {
      throw new Problem('VALIDATION_FAILED', {
        errors: [{ field: 'body.contentMd', message: 'This is too long for the class screen' }],
      });
    }
    await this.#as(identity, async (trx) => {
      // Stopping waits for this, or comes first. So nothing arrives after it.
      await trx
        .selectFrom('live_participants')
        .where('session_id', '=', id)
        .where('user_id', '=', identity.userId)
        .select('user_id')
        .forUpdate()
        .execute();
      const session = await trx
        .selectFrom('live_sessions')
        .where('id', '=', id)
        .select('status')
        .select(sql<boolean>`app_is_shown(id)`.as('shown'))
        .executeTakeFirst();
      if (!session) throw new Problem('NOT_FOUND');
      if (session.status !== 'live') throw new Problem('LIVE_NOT_ACTIVE');
      if (!session.shown) throw new Problem('SHARE_NOT_CONSENTED');
      await trx
        .insertInto('live_frames')
        .values({ session_id: id, user_id: identity.userId, content_md: contentMd })
        .onConflict((conflict) =>
          conflict.column('session_id').doUpdateSet({
            user_id: identity.userId,
            content_md: contentMd,
            updated_at: sql<Date>`now()`,
          }),
        )
        .execute();
    });
  }

  async answer(identity: Identity, exerciseId: string): Promise<Answer> {
    const place = await this.#as(identity, async (trx) => {
      const exercise = await trx
        .selectFrom('exercises as x')
        .innerJoin('live_sessions as s', 's.id', 'x.session_id')
        .innerJoin('live_participants as p', 'p.session_id', 's.id')
        .where('p.user_id', '=', identity.userId)
        .where('x.id', '=', exerciseId)
        .select(['s.module_id', 's.status', 'x.title', 'x.closed_at'])
        .executeTakeFirst();
      // Staff have no workbook, so there is nothing to write in here.
      if (!exercise?.module_id) throw new Problem('NOT_FOUND');
      const answer = await this.#answerTo(trx, identity.userId, exerciseId);
      if (!answer && (exercise.status !== 'live' || exercise.closed_at)) {
        throw new Problem('LIVE_NOT_ACTIVE', { detail: 'This exercise is closed' });
      }
      return { title: exercise.title, moduleId: exercise.module_id, answer };
    });
    if (place.answer) return place.answer;
    const workbookId = await this.#workbooks.open(identity, place.moduleId);
    return this.#as(identity, async (trx) => {
      // Two devices at once take turns, so there is one section.
      await trx
        .selectFrom('workbooks')
        .where('id', '=', workbookId)
        .select('id')
        .forUpdate()
        .execute();
      const already = await this.#answerTo(trx, identity.userId, exerciseId);
      if (already) return already;
      const sectionId = newId();
      await trx
        .insertInto('workbook_sections')
        .columns(['id', 'workbook_id', 'position', 'title'])
        .expression((eb) =>
          eb
            .selectFrom('workbook_sections')
            .where('workbook_id', '=', workbookId)
            .select((one) => [
              sql<string>`${sectionId}::uuid`.as('id'),
              sql<string>`${workbookId}::uuid`.as('workbook_id'),
              sql<number>`${one.fn.max('position')} + 1`.as('position'),
              sql<string>`${place.title}::text`.as('title'),
            ]),
        )
        .execute();
      await trx
        .insertInto('exercise_responses')
        .values({ exercise_id: exerciseId, user_id: identity.userId, section_id: sectionId })
        .execute();
      return { workbookId, sectionId };
    });
  }

  async done(identity: Identity, exerciseId: string, isDone: boolean): Promise<void> {
    await this.#as(identity, async (trx) => {
      const { numUpdatedRows } = await trx
        .updateTable('exercise_responses')
        .set({ done_at: isDone ? sql<Date>`now()` : null })
        .where('exercise_id', '=', exerciseId)
        .where('user_id', '=', identity.userId)
        .executeTakeFirst();
      if (numUpdatedRows > 0n) return;
      // Students start an answer first. For staff, being done is all there is to say.
      const training = await trx
        .selectFrom('exercises as x')
        .innerJoin('live_sessions as s', 's.id', 'x.session_id')
        .innerJoin('live_participants as p', 'p.session_id', 's.id')
        .where('p.user_id', '=', identity.userId)
        .where('x.id', '=', exerciseId)
        .where('s.cohort_id', 'is', null)
        .select(['s.status', 'x.closed_at'])
        .executeTakeFirst();
      if (!training) throw new Problem('NOT_FOUND');
      if (training.status !== 'live' || training.closed_at) throw new Problem('LIVE_NOT_ACTIVE');
      await trx
        .insertInto('exercise_responses')
        .values({
          exercise_id: exerciseId,
          user_id: identity.userId,
          done_at: isDone ? sql<Date>`now()` : null,
        })
        .onConflict((conflict) => conflict.columns(['exercise_id', 'user_id']).doNothing())
        .execute();
    });
  }
}
