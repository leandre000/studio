import type { DB } from '@studio/db';
import type { TrackContent } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import type { Uploads } from '../evidence/uploads.ts';
import { newId } from '../ids.ts';
import { Problem, type FieldError } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { settingsIn } from '../settings/settings.ts';
import { filesOf } from './files.ts';
import type { AuthoredTracks, TrackVersion } from './learning.controller.ts';

type Status = TrackVersion['status'];

const EMPTY: TrackContent = { title: '', summary: '', skills: [], mandatory: false, lessons: [] };

/** What is still missing before staff can read it. */
function gapsIn({ title, summary, lessons }: TrackContent, ready: ReadonlySet<string>) {
  const gaps: string[] = [];
  if (!title) gaps.push('The track has no title');
  if (!summary) gaps.push('The track does not say what it is about');
  if (lessons.length === 0) gaps.push('There is no lesson yet');
  for (const [index, lesson] of lessons.entries()) {
    const name = `Lesson ${index + 1}`;
    if (!lesson.title) gaps.push(`${name} has no title`);
    if (!lesson.body.trim() && lesson.files.length === 0) gaps.push(`${name} is empty`);
    if (lesson.files.some((id) => !ready.has(id)))
      gaps.push(`${name} has a file that is not ready`);
    for (const { question, options, correct, explanation } of lesson.questions) {
      const isWhole = question && explanation && options.every(Boolean) && correct < options.length;
      if (!isWhole) gaps.push(`${name} has a question that is not finished`);
    }
  }
  return [...new Set(gaps)].map((message): FieldError => ({ field: 'body.content', message }));
}

/** Tracks as the people who write them see them (FR-SLS-004). */
export class AuthoringService {
  readonly #database: Database;
  readonly #uploads: Uploads;

  constructor(database: Database, uploads: Uploads) {
    this.#database = database;
    this.#uploads = uploads;
  }

  async list(identity: Identity): Promise<AuthoredTracks> {
    const rows = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('learning_versions as v')
        .where(sql<boolean>`app_edits_track(v.track_id)`)
        .select([
          'v.id',
          'v.track_id',
          'v.version_no',
          'v.status',
          'v.published_at',
          sql<string>`v.content ->> 'title'`.as('title'),
          sql<number>`jsonb_array_length(v.content -> 'lessons')`.as('lessons'),
        ])
        .orderBy('v.track_id')
        .orderBy('v.version_no', 'desc')
        .execute(),
    );
    return {
      tracks: [...Map.groupBy(rows, ({ track_id }) => track_id)].map(([id, versions]) => ({
        id,
        title: versions[0]?.title ?? '',
        versions: versions.map((version) => ({
          id: version.id,
          versionNo: version.version_no,
          status: version.status as Status,
          lessons: version.lessons,
          publishedAt: version.published_at?.toISOString() ?? null,
        })),
      })),
    };
  }

  async read(identity: Identity, id: string): Promise<TrackVersion> {
    const { version, files, most } = await this.#database.as(identity, async (trx) => {
      const found = await trx
        .selectFrom('learning_versions as v')
        .where('v.id', '=', id)
        .where(sql<boolean>`app_edits_track(v.track_id)`)
        .select(['v.track_id', 'v.version_no', 'v.status', 'v.revision'])
        .select(sql<TrackContent>`v.content`.as('content'))
        .executeTakeFirst();
      if (!found) throw new Problem('NOT_FOUND');
      return {
        version: found,
        files: await filesOf(trx, found.track_id),
        most: (await settingsIn(trx)).files.resourceMb,
      };
    });
    // If a check was cut off, this starts it again.
    if (files.some(({ state }) => state === 'checking')) this.#uploads.check();
    return {
      id,
      trackId: version.track_id,
      versionNo: version.version_no,
      status: version.status as Status,
      revision: version.revision,
      content: version.content,
      uploadsOpen: this.#uploads.areOpen,
      testDataOnly: this.#uploads.testDataOnly,
      maxMegabytes: most,
      files,
    };
  }

  async start(identity: Identity, address: string | undefined): Promise<string> {
    return this.#database.as(identity, async (trx) => {
      const trackId = newId();
      await trx
        .insertInto('learning_tracks')
        .values({ id: trackId, created_by: identity.userId })
        .execute();
      return this.#newDraft(trx, identity, { trackId, versionNo: 1, content: EMPTY, address });
    });
  }

  async draft(identity: Identity, trackId: string, address: string | undefined): Promise<string> {
    return this.#database.as(identity, async (trx) => {
      const newest = await trx
        .selectFrom('learning_versions as v')
        .where('v.track_id', '=', trackId)
        .where(sql<boolean>`app_edits_track(v.track_id)`)
        .select(['v.id', 'v.status', 'v.version_no', sql<TrackContent>`v.content`.as('content')])
        .orderBy('v.version_no', 'desc')
        .limit(1)
        .forUpdate()
        .executeTakeFirst();
      if (!newest) throw new Problem('NOT_FOUND');
      if (newest.status === 'draft') return newest.id;
      const { content, version_no } = newest;
      return this.#newDraft(trx, identity, {
        trackId,
        versionNo: version_no + 1,
        content,
        address,
      });
    });
  }

  async save(
    identity: Identity,
    id: string,
    revision: number,
    content: TrackContent,
  ): Promise<number> {
    return this.#database.as(identity, async (trx) => {
      await this.#hold(trx, id, revision);
      await trx
        .updateTable('learning_versions')
        .set({
          content: JSON.stringify(content),
          mandatory: content.mandatory,
          revision: revision + 1,
        })
        .where('id', '=', id)
        .execute();
      return revision + 1;
    });
  }

  async publish(
    identity: Identity,
    id: string,
    revision: number,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { track_id: trackId, version_no, content } = await this.#hold(trx, id, revision);
      const files = await filesOf(trx, trackId);
      const ready = new Set(
        files.flatMap(({ state, id: file }) => (state === 'ready' ? file : [])),
      );
      const errors = gapsIn(content, ready);
      if (errors.length > 0) {
        throw new Problem('VALIDATION_FAILED', { detail: 'Some parts are missing', errors });
      }
      await this.#retirePublished(trx, trackId);
      await trx
        .updateTable('learning_versions')
        .set({ status: 'published', published_at: sql<Date>`now()` })
        .where('id', '=', id)
        .execute();
      await writeAudit(trx, {
        action: 'learning.published',
        actorId: identity.userId,
        target: { type: 'learning_track', id: trackId },
        detail: { versionNo: version_no },
        address,
      });
    });
  }

  async retire(identity: Identity, trackId: string, address: string | undefined): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      if (!(await this.#retirePublished(trx, trackId))) throw new Problem('NOT_FOUND');
      await writeAudit(trx, {
        action: 'learning.retired',
        actorId: identity.userId,
        target: { type: 'learning_track', id: trackId },
        address,
      });
    });
  }

  async discard(identity: Identity, id: string, address: string | undefined): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { track_id: trackId, version_no } = await this.#hold(trx, id);
      await trx.deleteFrom('learning_versions').where('id', '=', id).execute();
      const files = version_no === 1 ? await filesOf(trx, trackId) : [];
      // A track that never was more than this goes with it, unless files were added to it.
      if (version_no === 1 && files.length === 0) {
        await trx
          .deleteFrom('learning_tracks')
          .where('id', '=', trackId)
          .where((or) =>
            or.not(
              or.exists(
                or
                  .selectFrom('teaching_resources as r')
                  .whereRef('r.track_id', '=', 'learning_tracks.id')
                  .select('r.id'),
              ),
            ),
          )
          .execute();
      }
      await writeAudit(trx, {
        action: 'learning.draft_deleted',
        actorId: identity.userId,
        target: { type: 'learning_track', id: trackId },
        address,
      });
    });
  }

  async #newDraft(
    trx: Transaction<DB>,
    identity: Identity,
    {
      trackId,
      versionNo,
      content,
      address,
    }: {
      trackId: string;
      versionNo: number;
      content: TrackContent;
      address: string | undefined;
    },
  ): Promise<string> {
    const id = newId();
    await trx
      .insertInto('learning_versions')
      .values({
        id,
        track_id: trackId,
        version_no: versionNo,
        mandatory: content.mandatory,
        content: JSON.stringify(content),
      })
      .execute();
    await writeAudit(trx, {
      action: 'learning.draft_started',
      actorId: identity.userId,
      target: { type: 'learning_track', id: trackId },
      address,
    });
    return id;
  }

  async #retirePublished(trx: Transaction<DB>, trackId: string): Promise<boolean> {
    const retired = await trx
      .updateTable('learning_versions')
      .set({ status: 'retired' })
      .where('track_id', '=', trackId)
      .where('status', '=', 'published')
      // Everybody may read it, and an UPDATE would pass over it without a word.
      .where(sql<boolean>`app_edits_track(track_id)`)
      .returning('id')
      .executeTakeFirst();
    return retired !== undefined;
  }

  /** Holds the draft until the end, so that two changes come one after the other. */
  async #hold(trx: Transaction<DB>, id: string, revision?: number) {
    const draft = await trx
      .selectFrom('learning_versions as v')
      .where('v.id', '=', id)
      .where(sql<boolean>`app_edits_track(v.track_id)`)
      .select(['v.track_id', 'v.version_no', 'v.status', 'v.revision'])
      .select(sql<TrackContent>`v.content`.as('content'))
      .forUpdate()
      .executeTakeFirst();
    if (!draft) throw new Problem('NOT_FOUND');
    if (draft.status !== 'draft' || (revision !== undefined && draft.revision !== revision)) {
      throw new Problem('CONFLICT_REVISION');
    }
    return draft;
  }
}
