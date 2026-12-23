import { randomBytes } from 'node:crypto';
import type { DB } from '@studio/db';
import type { LiveScreen, LiveStatus } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Uploads } from '../evidence/uploads.ts';
import { hashToken } from '../identity/tokens.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import {
  countProgress,
  currentExercise,
  exercisesOf,
  expectLive,
  filesOf,
  hashCode,
  progressWith,
  type LiveParts,
} from './host.service.ts';
import type { OpenedScreen, Projection } from './projection.controller.ts';

const TOKEN_BYTES = 16;

/** The class screen. It reads as `system`, so this is all that decides what leaves here. */
export class ProjectionService {
  readonly #parts: LiveParts;
  readonly #uploads: Uploads;

  constructor(parts: LiveParts, uploads: Uploads) {
    this.#parts = parts;
    this.#uploads = uploads;
  }

  async open(code: string): Promise<OpenedScreen> {
    expectLive(this.#parts);
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const opened = await this.#parts.database.as('system', (trx) =>
      trx
        .updateTable('projection_tokens')
        .set({ code_hash: null, token_hash: hashToken(token), opened_at: sql<Date>`now()` })
        .where('code_hash', '=', hashCode(code))
        .where('code_expires_at', '>', sql<Date>`now()`)
        .where('revoked_at', 'is', null)
        .returning('session_id')
        .executeTakeFirst(),
    );
    if (!opened) {
      throw new Problem('NOT_FOUND', {
        detail: 'This code does not work. Ask the host for a new one',
      });
    }
    return { sessionId: opened.session_id, token };
  }

  async withToken(token: string): Promise<Projection> {
    expectLive(this.#parts);
    return this.#parts.database.as('system', async (trx) =>
      this.#read(trx, await this.#sessionFor(trx, token)),
    );
  }

  async forHost(identity: Identity, id: string): Promise<Projection> {
    expectLive(this.#parts);
    const { rows } = await this.#parts.database.as(identity, (trx) =>
      sql<{ runs: boolean }>`SELECT app_runs_session(${id}) AS runs`.execute(trx),
    );
    if (!rows[0]?.runs) throw new Problem('NOT_FOUND');
    return this.#parts.database.as('system', (trx) => this.#read(trx, id));
  }

  async slides(token: string): Promise<string> {
    expectLive(this.#parts);
    const file = await this.#parts.database.as('system', async (trx) =>
      trx
        .selectFrom('live_sessions as s')
        .innerJoin('teaching_resources as r', 'r.id', 's.slides_id')
        .where('s.id', '=', await this.#sessionFor(trx, token))
        .where('s.screen', '=', 'slides')
        .where('r.state', '=', 'ready')
        .where('r.deleted_at', 'is', null)
        .select(['r.storage_key', 'r.file_name', 'r.file_type'])
        .executeTakeFirst(),
    );
    if (!file) throw new Problem('NOT_FOUND');
    return this.#uploads.downloadLink(file, true);
  }

  async #sessionFor(trx: Transaction<DB>, token: string): Promise<string> {
    const found = await trx
      .selectFrom('projection_tokens')
      .where('token_hash', '=', hashToken(token))
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .select('session_id')
      .executeTakeFirst();
    if (!found) throw new Problem('NOT_FOUND');
    return found.session_id;
  }

  async #read(trx: Transaction<DB>, id: string): Promise<Projection> {
    const session = await trx
      .selectFrom('live_sessions')
      .where('id', '=', id)
      .selectAll()
      .executeTakeFirstOrThrow();
    const files = await filesOf(trx, id);
    const exercise = currentExercise(await exercisesOf(trx, id, files));
    const spotlight = await this.#spotlight(trx, id);
    const hasSlides = files.some((file) => file.id === session.slides_id);
    // What is not there any more, such as a student who left the cohort, leaves a blank screen.
    const isGone =
      (session.screen === 'spotlight' && !spotlight) ||
      (session.screen === 'slides' && !hasSlides) ||
      (session.screen === 'summary' && !exercise);
    return {
      title: session.title,
      status: session.status as LiveStatus,
      show: isGone ? 'blank' : (session.screen as LiveScreen),
      spotlight,
      slides:
        session.screen === 'slides' && session.slides_id && hasSlides
          ? { id: session.slides_id, page: session.slide }
          : null,
      exercise:
        exercise && ['spotlight', 'summary'].includes(session.screen)
          ? {
              title: exercise.title,
              prompt: exercise.prompt,
              counts: countProgress((await progressWith(trx, exercise.id)).values()),
            }
          : null,
    };
  }

  async #spotlight(trx: Transaction<DB>, id: string): Promise<Projection['spotlight']> {
    const { rows } = await sql<{
      number: number;
      first_name: string | null;
      content_md: string | null;
      updated_at: Date | null;
    }>`SELECT * FROM live_spotlight(${id})`.execute(trx);
    const [row] = rows;
    if (!row) return null;
    return {
      number: row.number,
      firstName: row.first_name,
      contentMd: row.content_md,
      updatedAt: row.updated_at?.toISOString() ?? null,
    };
  }
}
