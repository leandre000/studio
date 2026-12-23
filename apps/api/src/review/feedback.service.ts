import { statusAfter, type ArtifactStatus, type CourseCode } from '@studio/shared';
import { newId } from '../ids.ts';
import { queueEmail } from '../outbox.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { Feedback, NewComment } from './feedback.controller.ts';
import {
  addMessage,
  feedbackLink,
  messagesAbout,
  reviewLink,
  type ReviewParts,
} from './messages.ts';

/** The student's side of a review: sending work, and the conversation about it. */
export class FeedbackService {
  readonly #parts: ReviewParts;

  constructor(parts: ReviewParts) {
    this.#parts = parts;
  }

  async submit(identity: Identity, artifactId: string, note: string): Promise<void> {
    const { database, box, appOrigin } = this.#parts;
    await database.as(identity, async (trx) => {
      const artifact = await trx
        .selectFrom('artifacts')
        .where('id', '=', artifactId)
        .where('owner_id', '=', identity.userId)
        .where('deleted_at', 'is', null)
        .select(['status', 'title', 'enrollment_id', 'current_version'])
        .forUpdate()
        .executeTakeFirst();
      if (!artifact) throw new Problem('NOT_FOUND');
      const status = statusAfter(artifact.status as ArtifactStatus, 'submit');
      if (artifact.status === 'verified') throw new Problem('ALREADY_VERIFIED_LOCKED');
      if (!status) {
        throw new Problem('PREREQUISITE_UNMET', {
          detail:
            artifact.status === 'under_review'
              ? 'This is already waiting for a reviewer'
              : 'The file has to pass its check first',
        });
      }
      const id = newId();
      const { assignee_id } = await trx
        .insertInto('review_items')
        .values({
          id,
          enrollment_id: artifact.enrollment_id,
          artifact_id: artifactId,
          version_no: artifact.current_version,
          note,
        })
        .returning('assignee_id')
        .executeTakeFirstOrThrow();
      await trx.updateTable('artifacts').set({ status }).where('id', '=', artifactId).execute();
      await trx
        .updateTable('comments')
        .set({ state: 'addressed' })
        .where('artifact_id', '=', artifactId)
        .where('kind', '=', 'revision_prompt')
        .where('state', '=', 'open')
        .execute();
      // It went back to the person who had it before.
      if (assignee_id !== null) {
        await queueEmail(trx, box, {
          userId: assignee_id,
          template: 'review_assigned',
          data: { title: artifact.title, link: reviewLink(appOrigin, id) },
        });
      }
    });
  }

  async list(identity: Identity): Promise<Feedback> {
    return this.#parts.database.as(identity, async (trx) => {
      const rows = await trx
        .selectFrom('artifacts as a')
        .innerJoin('enrollments as e', 'e.id', 'a.enrollment_id')
        .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
        .innerJoin('courses as c', 'c.id', 'v.course_id')
        .where('a.owner_id', '=', identity.userId)
        .where('a.deleted_at', 'is', null)
        .where((eb) =>
          eb.exists(eb.selectFrom('comments as m').whereRef('m.artifact_id', '=', 'a.id')),
        )
        .select(['a.id', 'a.title', 'a.status', 'c.code'])
        .execute();
      const messages = await messagesAbout(
        trx,
        identity.userId,
        rows.map(({ id }) => id),
      );
      const newest = (id: string) => messages.get(id)?.at(-1)?.createdAt ?? '';
      return {
        threads: rows
          .toSorted((a, b) => newest(b.id).localeCompare(newest(a.id)))
          .map((row) => ({
            artifactId: row.id,
            title: row.title,
            // The database only accepts these values.
            courseCode: row.code as CourseCode,
            status: row.status as ArtifactStatus,
            messages: messages.get(row.id) ?? [],
          })),
      };
    });
  }

  async reply(identity: Identity, { artifactId, body }: NewComment): Promise<void> {
    const { database, box, appOrigin } = this.#parts;
    await database.as(identity, async (trx) => {
      const artifact = await trx
        .selectFrom('artifacts')
        .where('id', '=', artifactId)
        .where('deleted_at', 'is', null)
        .select(['owner_id', 'title'])
        .executeTakeFirst();
      if (!artifact) throw new Problem('NOT_FOUND');
      await addMessage(trx, {
        artifactId,
        authorId: identity.userId,
        body,
        kind: 'comment',
      });
      if (artifact.owner_id !== identity.userId) {
        await queueEmail(trx, box, {
          userId: artifact.owner_id,
          template: 'new_feedback',
          data: { title: artifact.title, link: feedbackLink(appOrigin, artifactId) },
        });
        return;
      }
      // The last member of staff who wrote reads the answer where they decided.
      const last = await trx
        .selectFrom('comments')
        .where('artifact_id', '=', artifactId)
        .where('author_id', '<>', identity.userId)
        .orderBy('created_at', 'desc')
        .select('author_id')
        .executeTakeFirst();
      const review = await trx
        .selectFrom('review_items')
        .where('artifact_id', '=', artifactId)
        .orderBy('submitted_at', 'desc')
        .select('id')
        .executeTakeFirst();
      if (last && review) {
        await queueEmail(trx, box, {
          userId: last.author_id,
          template: 'new_feedback',
          data: { title: artifact.title, link: reviewLink(appOrigin, review.id) },
        });
      }
    });
  }
}
