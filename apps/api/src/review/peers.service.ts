import type { DB } from '@studio/db';
import { isDraft, type ArtifactStatus, type CourseCode } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import { notify } from '../notifications/notify.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { addMessage, messagesAbout, studentNames, type ReviewParts } from './messages.ts';
import type { OpenPeerDraft, PeerDraft, PeerFeedback } from './peers.controller.ts';

const MOST_SHOWN = 50;

const openDrafts = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('artifacts as a')
    .innerJoin('enrollments as e', 'e.id', 'a.enrollment_id')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .where(sql<boolean>`a.id = ANY (app_peer_drafts())`)
    .select(['a.id', 'a.owner_id', 'a.title', 'c.code'])
    .select((eb) =>
      eb
        .exists(
          eb
            .selectFrom('comments as m')
            .whereRef('m.artifact_id', '=', 'a.id')
            .where('m.author_id', '=', userId),
        )
        .as('answered'),
    );

async function draftsFrom(
  trx: Transaction<DB>,
  rows: Awaited<ReturnType<ReturnType<typeof openDrafts>['execute']>>,
): Promise<PeerDraft[]> {
  const names = await studentNames(
    trx,
    rows.map(({ owner_id }) => owner_id),
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    // The database only accepts these values.
    courseCode: row.code as CourseCode,
    student: names.get(row.owner_id) ?? 'A classmate',
    answered: Boolean(row.answered),
  }));
}

/** Feedback between classmates, on drafts that the course lead has opened (FR-FDB-005). */
export class PeersService {
  readonly #parts: ReviewParts;

  constructor(parts: ReviewParts) {
    this.#parts = parts;
  }

  async open(
    identity: Identity,
    id: string,
    enabled: boolean,
    address: string | undefined,
  ): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const artifact = await trx
        .selectFrom('artifacts')
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .select(['status', 'peer_review_enabled', 'owner_id'])
        .select(sql<boolean>`app_leads_enrollment(enrollment_id)`.as('may_open'))
        .executeTakeFirst();
      if (!artifact) throw new Problem('NOT_FOUND');
      if (!artifact.may_open || artifact.owner_id === identity.userId) {
        throw new Problem('FORBIDDEN');
      }
      if (!isDraft(artifact.status as ArtifactStatus)) {
        throw new Problem('CONFLICT_REVISION', { detail: 'This is not a draft any more' });
      }
      if (artifact.peer_review_enabled === enabled) return;
      await trx
        .updateTable('artifacts')
        .set({ peer_review_enabled: enabled })
        .where('id', '=', id)
        .execute();
      await writeAudit(trx, {
        action: enabled ? 'peer_review.opened' : 'peer_review.closed',
        actorId: identity.userId,
        target: { type: 'artifact', id },
        address,
      });
    });
  }

  async list(identity: Identity): Promise<PeerDraft[]> {
    return this.#parts.database.as(identity, async (trx) =>
      draftsFrom(
        trx,
        await openDrafts(trx, identity.userId)
          .orderBy('a.created_at')
          .orderBy('a.id')
          .limit(MOST_SHOWN)
          .execute(),
      ),
    );
  }

  async read(identity: Identity, id: string): Promise<OpenPeerDraft> {
    const { draft, messages } = await this.#parts.database.as(identity, async (trx) => {
      const rows = await openDrafts(trx, identity.userId).where('a.id', '=', id).execute();
      const [found] = await draftsFrom(trx, rows);
      if (!found) throw new Problem('NOT_FOUND');
      const said = await messagesAbout(trx, identity.userId, [id]);
      return { draft: found, messages: said.get(id) ?? [] };
    });
    return { ...draft, messages, artifact: await this.#parts.evidence.read(identity, id) };
  }

  async give(
    identity: Identity,
    id: string,
    { works, change, question }: PeerFeedback,
  ): Promise<void> {
    await this.#parts.database.as(identity, async (trx) => {
      const draft = await trx
        .selectFrom('artifacts')
        .where('id', '=', id)
        .where(sql<boolean>`id = ANY (app_peer_drafts())`)
        .select(['owner_id', 'title'])
        .forUpdate()
        .executeTakeFirst();
      if (!draft) throw new Problem('NOT_FOUND');
      await addMessage(trx, {
        artifactId: id,
        authorId: identity.userId,
        kind: 'peer_feedback',
        body: [
          `What works: ${works}`,
          `What I would change: ${change}`,
          ...(question ? [`A question: ${question}`] : []),
        ].join('\n\n'),
      });
      await trx
        .updateTable('artifacts')
        .set({ status: 'peer_reviewed' })
        .where('id', '=', id)
        .execute();
      await notify(trx, this.#parts, {
        userId: draft.owner_id,
        kind: 'new_feedback',
        title: draft.title,
        about: { artifactId: id },
      });
    });
  }
}
