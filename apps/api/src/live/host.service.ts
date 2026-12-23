import { randomInt } from 'node:crypto';
import type { DB } from '@studio/db';
import {
  opensHere,
  type CourseCode,
  type ExerciseProgress,
  type FileType,
  type LiveMode,
  type LiveScreen,
  type LiveStatus,
} from '@studio/shared';
import { sql, type Transaction, type UpdateObject } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { hashToken } from '../identity/tokens.ts';
import { newId } from '../ids.ts';
import { lookedAfter } from '../insight/looked-after.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { staffNames } from '../review/messages.ts';
import type {
  ExerciseFacts,
  LiveChoices,
  LiveConsole,
  LiveSession,
  NewExercise,
  NewSession,
  ScreenChoice,
  ScreenCode,
  SessionChange,
} from './host.controller.ts';

/** Devices ask every few seconds. After this long, somebody is not here any more. */
const HERE_SECONDS = 30;
/** Without the letters and digits that look like others. */
const CODE_LETTERS = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 8;

export interface LiveParts {
  database: Database;
  enabled: boolean;
}

/** People leave out the dash, and use small letters. */
export const hashCode = (code: string): Buffer =>
  hashToken(code.toUpperCase().replaceAll(/[^0-9A-Z]/g, ''));

export function expectLive({ enabled }: LiveParts): void {
  if (!enabled) throw new Problem('FEATURE_DISABLED');
}

const sessions = (trx: Transaction<DB>) =>
  trx
    .selectFrom('live_sessions as s')
    .leftJoin('modules as m', 'm.id', 's.module_id')
    .leftJoin('course_versions as v', 'v.id', 'm.course_version_id')
    .leftJoin('courses as c', 'c.id', 'v.course_id')
    .leftJoin('cohorts as h', 'h.id', 's.cohort_id')
    // A class that this person cannot see is no session of theirs.
    .where((eb) => eb.or([eb('s.cohort_id', 'is', null), eb('h.id', 'is not', null)]))
    .where((eb) => eb.or([eb('s.cohort_id', 'is', null), eb('c.id', 'is not', null)]))
    .selectAll('s')
    .select(['m.title as module_title', 'h.name as cohort_name', 'c.code'])
    .select(sql<boolean>`app_runs_live(s.cohort_id, s.host_id)`.as('can_run'));

/** Files of the lessons that staff can read now. */
const staffFilesOf = (trx: Transaction<DB>) =>
  trx
    .selectFrom('teaching_resources as r')
    .innerJoin('learning_versions as v', 'v.track_id', 'r.track_id')
    .where('v.status', '=', 'published')
    .where('r.state', '=', 'ready')
    .where('r.deleted_at', 'is', null);

const studentsOf = (
  trx: Transaction<DB>,
  { module_id, cohort_id }: Pick<SessionRow, 'module_id' | 'cohort_id'>,
) =>
  trx
    .selectFrom('enrollments as e')
    .innerJoin('modules as m', 'm.course_version_id', 'e.course_version_id')
    .where('m.id', '=', module_id)
    .where('e.cohort_id', '=', cohort_id)
    .select((eb) => eb.cast<number>(eb.fn.countAll(), 'integer').as('students'));

export type SessionRow = Awaited<ReturnType<ReturnType<typeof sessions>['execute']>>[number];

/** The sessions somebody may see, with the names of their hosts. */
export async function sessionsFor(
  trx: Transaction<DB>,
  id?: string,
): Promise<(LiveSession & { row: SessionRow })[]> {
  const rows = await sessions(trx)
    .$if(id !== undefined, (query) => query.where('s.id', '=', id ?? ''))
    .orderBy('s.starts_at', 'desc')
    .limit(200)
    .execute();
  const names = await staffNames(
    trx,
    rows.map(({ host_id }) => host_id),
  );
  return rows.map((row) => ({
    row,
    id: row.id,
    title: row.title,
    classOf: row.cohort_id
      ? {
          // The database only accepts these values.
          courseCode: row.code as CourseCode,
          moduleTitle: row.module_title ?? '',
          cohortName: row.cohort_name ?? '',
        }
      : null,
    hostName: names.get(row.host_id) ?? 'Former staff',
    canRun: row.can_run,
    mode: row.mode as LiveMode,
    status: row.status as LiveStatus,
    startsAt: row.starts_at.toISOString(),
    startedAt: row.started_at?.toISOString() ?? null,
    endedAt: row.ended_at?.toISOString() ?? null,
  }));
}

export async function filesOf(trx: Transaction<DB>, sessionId: string) {
  const rows = await trx
    .selectFrom('live_session_resources as l')
    .innerJoin('teaching_resources as r', 'r.id', 'l.resource_id')
    .where('l.session_id', '=', sessionId)
    .where('r.state', '=', 'ready')
    .where('r.deleted_at', 'is', null)
    .orderBy('r.created_at')
    .select(['r.id', 'r.title', 'r.file_type'])
    .execute();
  return rows.map(({ id, title, file_type }) => ({ id, title, fileType: file_type as FileType }));
}

export async function exercisesOf(
  trx: Transaction<DB>,
  sessionId: string,
  files: Awaited<ReturnType<typeof filesOf>>,
): Promise<ExerciseFacts[]> {
  const rows = await trx
    .selectFrom('exercises')
    .where('session_id', '=', sessionId)
    .orderBy('created_at')
    .selectAll()
    .execute();
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    file: files.find(({ id }) => id === row.resource_id) ?? null,
    wordTarget: row.word_target,
    minutes: row.minutes,
    openedAt: row.opened_at?.toISOString() ?? null,
    closedAt: row.closed_at?.toISOString() ?? null,
  }));
}

/** The exercise that is open, or else the one opened last. */
export const currentExercise = <T extends Pick<ExerciseFacts, 'openedAt' | 'closedAt'>>(
  exercises: T[],
): T | undefined =>
  exercises.find(({ openedAt, closedAt }) => openedAt !== null && closedAt === null) ??
  exercises
    .filter(({ openedAt }) => openedAt !== null)
    .toSorted((a, b) => (b.openedAt ?? '').localeCompare(a.openedAt ?? ''))[0];

export const slidesOf = (
  { slides_id, slide }: SessionRow,
  files: Awaited<ReturnType<typeof filesOf>>,
) => {
  const file = files.find(({ id }) => id === slides_id);
  return file ? { id: file.id, title: file.title, page: slide } : null;
};

export async function progressWith(
  trx: Transaction<DB>,
  exerciseId: string,
): Promise<Map<string, ExerciseProgress>> {
  const { rows } = await sql<{ user_id: string; progress: ExerciseProgress }>`
    SELECT user_id, progress FROM live_progress(${exerciseId})`.execute(trx);
  return new Map(rows.map(({ user_id, progress }) => [user_id, progress]));
}

export function countProgress(progress: Iterable<ExerciseProgress>) {
  const counts = { not_started: 0, writing: 0, done: 0 };
  for (const one of progress) counts[one] += 1;
  return counts;
}

export class HostService {
  readonly #parts: LiveParts;

  constructor(parts: LiveParts) {
    this.#parts = parts;
  }

  /** One transaction as this person, unless the live studio is turned off. */
  async #as<T>(identity: Identity, work: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
    expectLive(this.#parts);
    return this.#parts.database.as(identity, work);
  }

  async choices(identity: Identity): Promise<LiveChoices> {
    const { rows, staffFiles } = await this.#as(identity, async (trx) => {
      const rows = await lookedAfter(trx, identity)
        .innerJoin('modules as m', 'm.course_version_id', 'v.id')
        .groupBy(['h.id', 'm.id', 'c.id'])
        .orderBy('h.name')
        .orderBy('c.sequence_no')
        .orderBy('m.position')
        .select(['h.id as cohort_id', 'h.name', 'm.id', 'm.title', 'm.position', 'c.code'])
        .execute();
      const staffFiles = await staffFilesOf(trx)
        .select(['r.id', 'r.title', 'r.file_type'])
        .select(sql<string>`v.content ->> 'title'`.as('track'))
        .orderBy('track')
        .orderBy('r.created_at')
        .execute();
      return { rows, staffFiles };
    });
    return {
      staffFiles: staffFiles.map(({ id, title, file_type, track }) => ({
        id,
        title,
        fileType: file_type as FileType,
        track,
      })),
      cohorts: [...Map.groupBy(rows, ({ cohort_id }) => cohort_id)].map(([id, modules]) => ({
        id,
        name: modules[0]?.name ?? '',
        modules: modules.map((module) => ({
          id: module.id,
          title: module.title,
          position: module.position,
          courseCode: module.code as CourseCode,
        })),
      })),
    };
  }

  async create(identity: Identity, session: NewSession): Promise<string> {
    return this.#as(identity, async (trx) => {
      const place = session.for;
      if (place) {
        const found = await lookedAfter(trx, identity)
          .innerJoin('modules as m', 'm.course_version_id', 'v.id')
          .where('h.id', '=', place.cohortId)
          .where('m.id', '=', place.moduleId)
          .select('m.id')
          .limit(1)
          .executeTakeFirst();
        if (!found) throw new Problem('NOT_FOUND');
      }
      const id = newId();
      await trx
        .insertInto('live_sessions')
        .values({
          id,
          cohort_id: place?.cohortId ?? null,
          module_id: place?.moduleId ?? null,
          host_id: identity.userId,
          title: session.title,
          mode: session.mode,
          starts_at: session.startsAt,
        })
        .execute();
      await this.#setFiles(trx, { id, moduleId: place?.moduleId ?? null }, session.resourceIds);
      return id;
    });
  }

  async change(identity: Identity, id: string, change: SessionChange): Promise<void> {
    await this.#as(identity, async (trx) => {
      const session = await this.#session(trx, id, ['scheduled', 'live']);
      const { title, startsAt, cancelled, resourceIds } = change;
      if ((startsAt !== undefined || cancelled) && session.status !== 'scheduled') {
        throw new Problem('LIVE_NOT_ACTIVE', { detail: 'This session has already started' });
      }
      if (resourceIds) await this.#setFiles(trx, { id, moduleId: session.module_id }, resourceIds);
      if (title === undefined && startsAt === undefined && !cancelled) return;
      await this.#update(trx, id, {
        ...(title !== undefined && { title }),
        ...(startsAt !== undefined && { starts_at: startsAt }),
        ...(cancelled && { status: 'cancelled' }),
      });
    });
  }

  async start(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#as(identity, async (trx) => {
      const { status } = await this.#session(trx, id, ['scheduled', 'live']);
      // Pressed twice, or by two people.
      if (status === 'live') return;
      await this.#update(trx, id, { status: 'live', started_at: sql<Date>`now()` });
      await writeAudit(trx, {
        action: 'live.started',
        actorId: identity.userId,
        target: { type: 'live_session', id },
        address,
      });
    });
  }

  async end(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#as(identity, async (trx) => {
      const { status } = await this.#session(trx, id, ['live', 'ended']);
      if (status === 'ended') return;
      // The database takes back the codes and stops everybody's sharing in the same step.
      await this.#update(trx, id, { status: 'ended', ended_at: sql<Date>`now()` });
      await writeAudit(trx, {
        action: 'live.ended',
        actorId: identity.userId,
        target: { type: 'live_session', id },
        address,
      });
    });
  }

  async switchMode(identity: Identity, id: string, mode: LiveMode): Promise<void> {
    await this.#as(identity, async (trx) => {
      await this.#session(trx, id, ['scheduled', 'live']);
      await this.#update(trx, id, { mode });
    });
  }

  async show(
    identity: Identity,
    id: string,
    choice: ScreenChoice,
    address: string | undefined,
  ): Promise<void> {
    await this.#as(identity, async (trx) => {
      const before = await this.#session(trx, id, ['live']);
      const spotlight = choice.show === 'spotlight' ? choice.userId : null;
      if (spotlight !== null && before.cohort_id === null) {
        throw new Problem('SHARE_NOT_CONSENTED', { detail: 'Staff have nothing to share here' });
      }
      if (spotlight !== null) {
        const participant = await trx
          .selectFrom('live_participants')
          .where('session_id', '=', id)
          .where('user_id', '=', spotlight)
          .select('sharing')
          .executeTakeFirst();
        if (!participant) throw new Problem('NOT_FOUND');
        if (!participant.sharing) {
          throw new Problem('SHARE_NOT_CONSENTED', { detail: 'This student is not sharing now' });
        }
      }
      if (choice.show === 'slides') {
        const files = await filesOf(trx, id);
        const file = files.find((one) => one.id === choice.resourceId);
        if (!file || !opensHere(file.fileType)) throw new Problem('NOT_FOUND');
      }
      await this.#update(trx, id, {
        screen: choice.show,
        spotlight_user_id: spotlight,
        ...(choice.show === 'slides' && { slides_id: choice.resourceId, slide: choice.page }),
      });
      if (before.spotlight_user_id !== spotlight) {
        await writeAudit(trx, {
          action: 'live.spotlight',
          actorId: identity.userId,
          target: { type: 'live_session', id },
          detail: { from: before.spotlight_user_id, to: spotlight },
          address,
        });
      }
    });
  }

  async addExercise(identity: Identity, id: string, exercise: NewExercise): Promise<string> {
    return this.#as(identity, async (trx) => {
      await this.#session(trx, id, ['scheduled', 'live']);
      if (exercise.resourceId !== null) {
        const files = await filesOf(trx, id);
        if (!files.some((file) => file.id === exercise.resourceId)) throw new Problem('NOT_FOUND');
      }
      const exerciseId = newId();
      await trx
        .insertInto('exercises')
        .values({
          id: exerciseId,
          session_id: id,
          title: exercise.title,
          prompt: exercise.prompt,
          resource_id: exercise.resourceId,
          word_target: exercise.wordTarget,
          minutes: exercise.minutes,
        })
        .execute();
      return exerciseId;
    });
  }

  async openExercise(identity: Identity, id: string, open: boolean): Promise<void> {
    await this.#as(identity, async (trx) => {
      const exercise = await trx
        .selectFrom('exercises')
        .where('id', '=', id)
        .select('session_id')
        .executeTakeFirst();
      if (!exercise) throw new Problem('NOT_FOUND');
      await this.#session(trx, exercise.session_id, ['live']);
      // Opening one closes the other.
      await trx
        .updateTable('exercises')
        .set({ closed_at: sql<Date>`now()` })
        .where('session_id', '=', exercise.session_id)
        .where('opened_at', 'is not', null)
        .where('closed_at', 'is', null)
        .$if(open, (query) => query.where('id', '<>', id))
        .$if(!open, (query) => query.where('id', '=', id))
        .execute();
      if (!open) return;
      await trx
        .updateTable('exercises')
        .set({ opened_at: sql<Date>`coalesce(opened_at, now())`, closed_at: null })
        .where('id', '=', id)
        .execute();
    });
  }

  async issueCode(
    identity: Identity,
    sessionId: string,
    address: string | undefined,
  ): Promise<ScreenCode> {
    const letters = Array.from(
      { length: CODE_LENGTH },
      () => CODE_LETTERS[randomInt(CODE_LETTERS.length)],
    ).join('');
    const id = newId();
    return this.#as(identity, async (trx) => {
      await this.#session(trx, sessionId, ['scheduled', 'live']);
      const { code_expires_at } = await trx
        .insertInto('projection_tokens')
        .values({
          id,
          session_id: sessionId,
          code_hash: hashCode(letters),
          created_by: identity.userId,
        })
        .returning('code_expires_at')
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        action: 'live.code_issued',
        actorId: identity.userId,
        target: { type: 'live_session', id: sessionId },
        detail: { token: id },
        address,
      });
      return {
        id,
        code: `${letters.slice(0, CODE_LENGTH / 2)}-${letters.slice(CODE_LENGTH / 2)}`,
        expiresAt: code_expires_at.toISOString(),
      };
    });
  }

  async revokeCode(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#as(identity, async (trx) => {
      const token = await trx
        .selectFrom('projection_tokens')
        .where('id', '=', id)
        .select(['session_id', 'revoked_at'])
        .executeTakeFirst();
      if (!token) throw new Problem('NOT_FOUND');
      if (token.revoked_at) return;
      await trx
        .updateTable('projection_tokens')
        .set({ revoked_at: sql<Date>`now()` })
        .where('id', '=', id)
        .execute();
      await writeAudit(trx, {
        action: 'live.code_revoked',
        actorId: identity.userId,
        target: { type: 'live_session', id: token.session_id },
        detail: { token: id },
        address,
      });
    });
  }

  async console(identity: Identity, id: string): Promise<LiveConsole> {
    return this.#as(identity, async (trx) => {
      const [found] = await sessionsFor(trx, id);
      if (!found || !(await this.#runs(trx, id))) throw new Problem('NOT_FOUND');
      const { row, ...session } = found;
      const files = await filesOf(trx, id);
      const exercises = await exercisesOf(trx, id, files);
      const progress = new Map(
        await Promise.all(
          exercises.map(async (one) => [one.id, await progressWith(trx, one.id)] as const),
        ),
      );
      const current = progress.get(currentExercise(exercises)?.id ?? '');
      const isForStaff = row.cohort_id === null;
      const participants = await trx
        .selectFrom('live_participants as p')
        .leftJoin('users as u', 'u.id', 'p.user_id')
        .where('p.session_id', '=', id)
        .orderBy('p.number')
        .selectAll('p')
        .select([
          'u.full_name',
          sql<boolean>`p.left_at IS NULL
            AND p.seen_at > now() - make_interval(secs => ${HERE_SECONDS})`.as('here'),
        ])
        .execute();
      const staff = isForStaff
        ? await staffNames(
            trx,
            participants.map(({ user_id }) => user_id),
          )
        : undefined;
      const expected = isForStaff ? undefined : await studentsOf(trx, row).executeTakeFirst();
      const codes = await trx
        .selectFrom('projection_tokens')
        .where('session_id', '=', id)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', sql<Date>`now()`)
        .where((eb) =>
          eb.or([eb('opened_at', 'is not', null), eb('code_expires_at', '>', sql<Date>`now()`)]),
        )
        .orderBy('created_at')
        .select(['id', 'created_at', 'opened_at'])
        .execute();
      return {
        session,
        screen: row.screen as LiveScreen,
        spotlightUserId: row.spotlight_user_id,
        slides: slidesOf(row, files),
        files,
        exercises: exercises.map((one) => ({
          ...one,
          counts: countProgress(progress.get(one.id)?.values() ?? []),
        })),
        expected: expected?.students ?? null,
        participants: participants.map((one) => ({
          userId: one.user_id,
          fullName:
            staff?.get(one.user_id) ??
            one.full_name ??
            // Somebody who has moved to a cohort of others.
            (isForStaff ? 'Former staff' : 'Former student'),
          number: one.number,
          joinedAt: one.joined_at.toISOString(),
          here: row.status === 'live' && one.here,
          sharing: one.sharing,
          showsName: one.show_name,
          progress: current?.get(one.user_id) ?? null,
        })),
        codes: codes.map((one) => ({
          id: one.id,
          createdAt: one.created_at.toISOString(),
          opened: one.opened_at !== null,
        })),
      };
    });
  }

  async #runs(trx: Transaction<DB>, id: string): Promise<boolean> {
    const { rows } = await sql<{ runs: boolean }>`SELECT app_runs_session(${id}) AS runs`.execute(
      trx,
    );
    return rows[0]?.runs === true;
  }

  /** The session, if this person runs it and it is far enough. Others wait for the change. */
  async #session(trx: Transaction<DB>, id: string, expected: LiveStatus[]) {
    const session = await trx
      .selectFrom('live_sessions')
      .where('id', '=', id)
      .selectAll()
      .forUpdate()
      .executeTakeFirst();
    if (!session || !(await this.#runs(trx, id))) throw new Problem('NOT_FOUND');
    if (!expected.includes(session.status as LiveStatus)) throw new Problem('LIVE_NOT_ACTIVE');
    return session;
  }

  async #update(
    trx: Transaction<DB>,
    id: string,
    change: UpdateObject<DB, 'live_sessions'>,
  ): Promise<void> {
    await trx.updateTable('live_sessions').set(change).where('id', '=', id).execute();
  }

  /** Files of any module of the same course, or of any lessons for staff. */
  async #setFiles(
    trx: Transaction<DB>,
    session: { id: string; moduleId: string | null },
    resourceIds: string[],
  ): Promise<void> {
    const wanted = [...new Set(resourceIds)];
    await trx.deleteFrom('live_session_resources').where('session_id', '=', session.id).execute();
    if (wanted.length === 0) return;
    const found = session.moduleId
      ? await trx
          .selectFrom('teaching_resources as r')
          .innerJoin('modules as m', 'm.id', 'r.module_id')
          .innerJoin('modules as here', 'here.course_version_id', 'm.course_version_id')
          .where('here.id', '=', session.moduleId)
          .where('r.id', 'in', wanted)
          .where('r.state', '=', 'ready')
          .where('r.deleted_at', 'is', null)
          .select('r.id')
          .execute()
      : await staffFilesOf(trx).where('r.id', 'in', wanted).select('r.id').execute();
    if (found.length !== wanted.length) throw new Problem('NOT_FOUND');
    await trx
      .insertInto('live_session_resources')
      .values(wanted.map((resource_id) => ({ session_id: session.id, resource_id })))
      .execute();
  }
}
