import type { DB } from '@studio/db';
import type { CommentKind, CommentState } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../database.ts';
import type { EvidenceService } from '../evidence/evidence.service.ts';
import { newId } from '../ids.ts';
import type { SecretBox } from '../secret-box.ts';
import type { Message } from './review.controller.ts';

export interface ReviewParts {
  database: Database;
  box: SecretBox;
  evidence: EvidenceService;
  appOrigin: string;
}

/** Students see the names of staff, and nothing else about them, through this. */
export async function staffNames(
  trx: Transaction<DB>,
  ids: (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const { rows } = await sql<{ id: string; full_name: string }>`
    SELECT id, full_name FROM staff_names(${wanted}::uuid[])`.execute(trx);
  return new Map(rows.map(({ id, full_name }) => [id, full_name]));
}

/** What was said about these pieces of evidence, the oldest first. */
export async function messagesAbout(
  trx: Transaction<DB>,
  userId: string,
  artifactIds: string[],
): Promise<Map<string, Message[]>> {
  if (artifactIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom('comments as c')
    .innerJoin('artifacts as a', 'a.id', 'c.artifact_id')
    .where('c.artifact_id', 'in', artifactIds)
    .orderBy('c.created_at')
    .orderBy('c.id')
    .select([
      'c.id',
      'c.artifact_id',
      'c.author_id',
      'a.owner_id',
      'c.kind',
      'c.state',
      'c.body',
      'c.created_at',
    ])
    .execute();
  const names = await staffNames(
    trx,
    rows.map(({ author_id }) => author_id),
  );
  const found = new Map<string, Message[]>();
  for (const row of rows) {
    const messages = found.get(row.artifact_id) ?? [];
    messages.push({
      id: row.id,
      mine: row.author_id === userId,
      byStudent: row.author_id === row.owner_id,
      author: names.get(row.author_id) ?? null,
      // The database only accepts these values.
      kind: row.kind as CommentKind,
      state: row.state as CommentState,
      body: row.body,
      createdAt: row.created_at.toISOString(),
    });
    found.set(row.artifact_id, messages);
  }
  return found;
}

export async function addMessage(
  trx: Transaction<DB>,
  message: { artifactId: string; authorId: string; body: string; kind: CommentKind },
): Promise<void> {
  await trx
    .insertInto('comments')
    .values({
      id: newId(),
      artifact_id: message.artifactId,
      author_id: message.authorId,
      body: message.body,
      kind: message.kind,
    })
    .execute();
}

export const feedbackLink = (appOrigin: string, artifactId: string): string =>
  `${appOrigin}/studio/feedback?about=${artifactId}`;

export const reviewLink = (appOrigin: string, itemId: string): string =>
  `${appOrigin}/ops/queue?item=${itemId}`;
