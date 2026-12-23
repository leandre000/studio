import { sql } from 'kysely';
import type { Logger } from 'pino';
import sharp from 'sharp';
import { newId } from '../ids.ts';
import { JobLoop } from '../job-loop.ts';
import { notify } from '../notifications/notify.ts';
import { picturesOf } from './paper.ts';
import { contentOf, viewOf, type PublishingParts } from './papers.service.ts';
import { paperPdf } from './paper-pdf.ts';

/** Longer than making one can take, so that nobody else starts on the same paper. */
const CLAIM_MINUTES = 3;
const MAX_WAIT_MINUTES = 12 * 60;

interface Parts extends Omit<PublishingParts, 'render'> {
  logger: Logger;
  /** Called once there are emails to send. */
  sendEmail: () => void;
  /** Called once there is an old file to remove. */
  removeFiles: () => void;
}

/** Makes the PDF of a paper, and then asks for approval. It never gives up on one. */
export class PaperRenderer extends JobLoop {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    super('making papers', parts.logger);
    this.#parts = parts;
  }

  protected get canRun(): boolean {
    return this.#parts.uploads.storage !== undefined;
  }

  protected async doNext(): Promise<boolean> {
    const { database, uploads, logger, sendEmail, removeFiles } = this.#parts;
    const { storage } = uploads;
    if (!storage) return false;
    const { rows } = await database.as('system', (trx) =>
      sql<{ id: string; attempts: number }>`
        UPDATE publications
           SET render_attempts = render_attempts + 1,
               render_at = now() + make_interval(mins =>
                 least(${CLAIM_MINUTES} * 2 ^ least(render_attempts, 10), ${MAX_WAIT_MINUTES})::int)
         WHERE id = (SELECT id FROM publications WHERE render_at <= now()
                      ORDER BY render_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, render_attempts AS attempts`.execute(trx),
    );
    const [job] = rows;
    if (!job) return false;
    const key = `papers/${newId()}.pdf`;
    try {
      const { view, pictures } = await this.#read(job.id);
      const small = await Promise.all(
        pictures.map(async (picture) =>
          picture === undefined
            ? undefined
            : sharp(await storage.read(picture))
                .jpeg({ quality: 80 })
                .toBuffer(),
        ),
      );
      await storage.write(key, await paperPdf(view, small), 'application/pdf');
      await this.#finish(job.id, key);
    } catch (error) {
      logger.error({ err: error, attempts: job.attempts }, 'could not make a paper yet');
      return true;
    }
    sendEmail();
    removeFiles();
    return true;
  }

  async #read(id: string) {
    const { database, uploads } = this.#parts;
    return database.as('system', async (trx) => {
      const paper = await trx
        .selectFrom('publications')
        .where('id', '=', id)
        .select(['title', 'content', 'author_id', 'anonymised_at', 'published_at'])
        .executeTakeFirstOrThrow();
      const content = contentOf(paper);
      const ids = content.evidence.map(({ artifactId }) => artifactId);
      const keys = await picturesOf(trx, ids);
      return {
        view: await viewOf(trx, uploads, { ...paper, content }),
        pictures: ids.map((artifactId) => keys.get(artifactId)),
      };
    });
  }

  async #finish(id: string, key: string): Promise<void> {
    await this.#parts.database.as('system', async (trx) => {
      const before = await trx
        .selectFrom('publications')
        .where('id', '=', id)
        .select(['status', 'title', 'pdf_key', 'enrollment_id'])
        .forUpdate()
        .executeTakeFirst();
      // Taken back or erased meanwhile, so nobody needs the file.
      const isGone = !before || before.status === 'revoked';
      const old = isGone ? key : before.pdf_key;
      if (old) {
        await trx
          .insertInto('files_to_remove')
          .values({ storage_key: old })
          .onConflict((conflict) => conflict.doNothing())
          .execute();
      }
      if (isGone) return;
      const isNew = before.status === 'rendering';
      await trx
        .updateTable('publications')
        .set({ pdf_key: key, render_at: null, ...(isNew && { status: 'pending_approval' }) })
        .where('id', '=', id)
        .execute();
      if (!isNew) return;
      const { rows } = await sql<{ person: string }>`
        SELECT person FROM paper_approvers(${before.enrollment_id})`.execute(trx);
      for (const { person } of rows) {
        await notify(trx, this.#parts, {
          userId: person,
          kind: 'paper_waiting',
          title: before.title,
          about: { paperId: id, isForStaff: true },
        });
      }
    });
  }

  protected async msUntilNext(): Promise<number | null> {
    const { rows } = await this.#parts.database.as('system', (trx) =>
      sql<{ wait: number | null }>`
        SELECT extract(epoch FROM min(render_at) - now())::float * 1000 AS wait
          FROM publications`.execute(trx),
    );
    return rows[0]?.wait ?? null;
  }
}
