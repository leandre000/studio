import type { Source } from '@studio/shared';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { SourceDetails } from './sources.controller.ts';

const columnsOf = ({ publishedIn, ...details }: SourceDetails) => ({
  ...details,
  published_in: publishedIn,
});

/** The database shows and changes only a student's own. */
export class SourcesService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity): Promise<Source[]> {
    const rows = await this.#database.as(identity, (trx) =>
      trx.selectFrom('sources').selectAll().orderBy('created_at', 'desc').execute(),
    );
    return rows.map(({ id, authors, year, title, published_in, url }) => ({
      id,
      authors,
      year,
      title,
      publishedIn: published_in,
      url,
    }));
  }

  async add(identity: Identity, details: SourceDetails): Promise<string> {
    const id = newId();
    await this.#database.as(identity, (trx) =>
      trx
        .insertInto('sources')
        .values({ id, owner_id: identity.userId, ...columnsOf(details) })
        .execute(),
    );
    return id;
  }

  async change(identity: Identity, id: string, details: SourceDetails): Promise<void> {
    const { numUpdatedRows } = await this.#database.as(identity, (trx) =>
      trx.updateTable('sources').set(columnsOf(details)).where('id', '=', id).executeTakeFirst(),
    );
    if (numUpdatedRows === 0n) throw new Problem('NOT_FOUND');
  }

  async remove(identity: Identity, id: string): Promise<void> {
    const { numDeletedRows } = await this.#database.as(identity, (trx) =>
      trx.deleteFrom('sources').where('id', '=', id).executeTakeFirst(),
    );
    if (numDeletedRows === 0n) throw new Problem('NOT_FOUND');
  }
}
