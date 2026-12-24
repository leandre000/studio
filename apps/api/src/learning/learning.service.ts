import type { DB } from '@studio/db';
import type { TrackContent } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import { certificatePdf } from './certificate.ts';
import { filesOf } from './files.ts';
import type { Answer, Completion, Track, Tracks } from './learning.controller.ts';

/** What staff can read now. */
const published = (trx: Transaction<DB>) =>
  trx
    .selectFrom('learning_versions as v')
    .where('v.status', '=', 'published')
    .select(['v.track_id', 'v.mandatory', sql<TrackContent>`v.content`.as('content')]);

async function contentOf(trx: Transaction<DB>, trackId: string) {
  const track = await published(trx).where('v.track_id', '=', trackId).executeTakeFirst();
  if (!track) throw new Problem('NOT_FOUND');
  return track;
}

const lessonsDone = async (trx: Transaction<DB>, userId: string): Promise<ReadonlySet<string>> => {
  const rows = await trx
    .selectFrom('lesson_progress')
    .where('user_id', '=', userId)
    .select('lesson_id')
    .execute();
  return new Set(rows.map(({ lesson_id }) => lesson_id));
};

/** Lessons for staff. How somebody learns is for them alone (FR-SLS-003, FR-SLS-007). */
export class LearningService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async list(identity: Identity): Promise<Tracks> {
    return this.#database.as(identity, async (trx) => {
      const done = await lessonsDone(trx, identity.userId);
      const tracks = await published(trx)
        .orderBy('v.mandatory', 'desc')
        .orderBy('v.track_id')
        .execute();
      return {
        tracks: tracks.map(({ track_id, mandatory, content }) => ({
          id: track_id,
          title: content.title,
          summary: content.summary,
          skills: content.skills,
          mandatory,
          lessons: content.lessons.length,
          done: content.lessons.filter(({ id }) => done.has(id)).length,
        })),
      };
    });
  }

  async read(identity: Identity, trackId: string): Promise<Track> {
    return this.#database.as(identity, async (trx) => {
      const { content, mandatory } = await contentOf(trx, trackId);
      const done = await lessonsDone(trx, identity.userId);
      const files = await filesOf(trx, trackId);
      const attempts = await trx
        .selectFrom('quiz_attempts')
        .where('user_id', '=', identity.userId)
        .where('track_id', '=', trackId)
        .distinctOn('question_id')
        .select(['question_id', 'chosen'])
        .orderBy('question_id')
        .orderBy('at', 'desc')
        .execute();
      const chosen = new Map(attempts.map((row) => [row.question_id, row.chosen]));
      return {
        id: trackId,
        title: content.title,
        mandatory,
        lessons: content.lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          minutes: lesson.minutes,
          body: lesson.body,
          done: done.has(lesson.id),
          files: files.filter(({ id, state }) => state === 'ready' && lesson.files.includes(id)),
          questions: lesson.questions.map(({ id, question, options, correct, explanation }) => {
            const last = chosen.get(id);
            return {
              id,
              question,
              options,
              // The question can have changed since.
              answer:
                last === undefined || last >= options.length
                  ? null
                  : { chosen: last, correct: last === correct, explanation },
            };
          }),
        })),
      };
    });
  }

  /** For the person alone, whether the lessons were mandatory or not (FR-SLS-008). */
  async certificate(identity: Identity, trackId: string): Promise<Buffer> {
    const facts = await this.#database.as(identity, async (trx) => {
      const { content } = await contentOf(trx, trackId);
      const finished = await trx
        .selectFrom('lesson_progress')
        .where('user_id', '=', identity.userId)
        .where(
          'lesson_id',
          'in',
          content.lessons.map(({ id }) => id),
        )
        .orderBy('completed_at', 'desc')
        .select('completed_at')
        .execute();
      const [last] = finished;
      if (!last || finished.length < content.lessons.length) {
        throw new Problem('PREREQUISITE_UNMET', { detail: 'Finish every lesson first' });
      }
      const { full_name } = await trx
        .selectFrom('users')
        .where('id', '=', identity.userId)
        .select('full_name')
        .executeTakeFirstOrThrow();
      return { content, name: full_name, finishedAt: last.completed_at };
    });
    return certificatePdf(facts);
  }

  async complete(identity: Identity, trackId: string, lessonId: string): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { content } = await contentOf(trx, trackId);
      if (!content.lessons.some(({ id }) => id === lessonId)) throw new Problem('NOT_FOUND');
      await trx
        .insertInto('lesson_progress')
        .values({ user_id: identity.userId, track_id: trackId, lesson_id: lessonId })
        .onConflict((conflict) => conflict.doNothing())
        .execute();
    });
  }

  async attempt(
    identity: Identity,
    trackId: string,
    questionId: string,
    chosen: number,
  ): Promise<Answer> {
    return this.#database.as(identity, async (trx) => {
      const { content } = await contentOf(trx, trackId);
      const question = content.lessons
        .flatMap(({ questions }) => questions)
        .find(({ id }) => id === questionId);
      if (!question || chosen >= question.options.length) throw new Problem('NOT_FOUND');
      const correct = chosen === question.correct;
      await trx
        .insertInto('quiz_attempts')
        .values({
          id: newId(),
          user_id: identity.userId,
          track_id: trackId,
          question_id: questionId,
          chosen,
          correct,
        })
        .execute();
      return { chosen, correct, explanation: question.explanation };
    });
  }

  async completion(identity: Identity, address: string | undefined): Promise<Completion> {
    return this.#database.as(identity, async (trx) => {
      const tracks = await published(trx)
        .where('v.mandatory', '=', true)
        .orderBy('v.track_id')
        .execute();
      const { rows } = await sql<{ id: string; full_name: string; done: string[] }>`
        SELECT user_id AS id, full_name,
               coalesce(array_agg(track_id ORDER BY track_id) FILTER (WHERE done), '{}') AS done
          FROM mandatory_completion()
         GROUP BY user_id, full_name ORDER BY full_name, user_id`.execute(trx);
      // Looking at how colleagues are doing leaves a trace (prompt 6.3).
      await writeAudit(trx, {
        action: 'learning.completion_viewed',
        actorId: identity.userId,
        address,
      });
      return {
        tracks: tracks.map(({ track_id, content }) => ({ id: track_id, title: content.title })),
        people: rows.map(({ id, full_name, done }) => ({ id, fullName: full_name, done })),
      };
    });
  }
}
