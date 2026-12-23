import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';
import type { CoursesService } from '../courses/courses.service.ts';
import type { Database } from '../database.ts';
import type { Identity } from '../request-context.ts';
import { earnAchievements, momentsOf, seeMoments } from './achievements.ts';
import type { Dashboard, Engagement } from './home.controller.ts';
import { isComplete, isVerified, milestonesOf, outcomesOf, type OutcomeRow } from './outcomes.ts';
import { streakOf } from './streak.ts';
import { THIS_WEEK } from './writing-week.ts';

type CourseState = Dashboard['courses'][number]['state'];

const DUE_SOON_MS = 7 * 86_400_000;
const PORTFOLIO_LIMIT = 5;

/** Every module of the person's courses, with what they wrote for it. */
const modulesOf = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('enrollments as e')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .innerJoin('modules as m', 'm.course_version_id', 'v.id')
    .leftJoin('workbooks as w', (join) =>
      join.onRef('w.module_id', '=', 'm.id').onRef('w.enrollment_id', '=', 'e.id'),
    )
    .leftJoin('workbook_sections as s', 's.workbook_id', 'w.id')
    .where('e.user_id', '=', userId)
    .groupBy(['m.id', 'c.id', 'w.id', 'e.id'])
    .orderBy('m.position')
    .select((eb) => [
      'c.code as course',
      'e.created_at as joined_at',
      'm.id',
      'm.title',
      'm.word_target',
      'm.due_at',
      'w.id as workbook_id',
      eb.fn.coalesce('w.active_seconds', eb.lit(0)).as('active_seconds'),
      eb.cast<number>(eb.fn.coalesce(eb.fn.sum('s.word_count'), eb.lit(0)), 'integer').as('words'),
      eb.fn.max('s.updated_at').as('written_at'),
    ]);

const evidenceOf = (trx: Transaction<DB>, userId: string) =>
  trx
    .selectFrom('artifacts as a')
    .innerJoin('enrollments as e', 'e.id', 'a.enrollment_id')
    .innerJoin('course_versions as v', 'v.id', 'e.course_version_id')
    .innerJoin('courses as c', 'c.id', 'v.course_id')
    .where('a.owner_id', '=', userId)
    .where('a.deleted_at', 'is', null)
    .orderBy('a.updated_at', 'desc')
    .select((eb) => [
      'a.id',
      'a.title',
      'a.status',
      'a.verified_version',
      'c.code as course',
      eb
        .selectFrom('evidence_links as l')
        .innerJoin('outcomes as o', 'o.id', 'l.outcome_id')
        .whereRef('l.artifact_id', '=', 'a.id')
        .select((min) => min.fn.min('o.code').as('code'))
        .as('outcome_code'),
    ]);

type ModuleRow = Awaited<ReturnType<ReturnType<typeof modulesOf>['execute']>>[number];
type EvidenceRow = Awaited<ReturnType<ReturnType<typeof evidenceOf>['execute']>>[number];

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

const wordsLeftIn = ({ word_target: target, words }: ModuleRow) =>
  target === null ? null : Math.max(0, target - words);

/** The course last written in, or else the last one joined that is not complete. */
function currentCourse(modules: ModuleRow[], isDone: (course: string) => boolean) {
  const open = modules.filter(({ course }) => !isDone(course));
  const candidates = open.length > 0 ? open : modules;
  const newest = (time: (module: ModuleRow) => Date | null) =>
    candidates.reduce<ModuleRow | undefined>(
      (best, module) =>
        (time(module)?.getTime() ?? 0) > ((best && time(best))?.getTime() ?? 0) ? module : best,
      undefined,
    );
  return (newest((module) => module.written_at) ?? newest((module) => module.joined_at))?.course;
}

/** One thing to do, by fixed rules: what somebody waits for first, then writing, then evidence. */
function nextActionFor(
  modules: ModuleRow[],
  outcomes: OutcomeRow[],
  evidence: EvidenceRow[],
  now: number,
): Dashboard['nextAction'] {
  // The one that has waited longest.
  const revision = evidence.findLast(({ status }) => status === 'revision_needed');
  if (revision) {
    return { kind: 'revise', title: revision.title, outcomeCode: revision.outcome_code };
  }
  const refused = evidence.find(({ status }) => status === 'quarantined');
  if (refused) return { kind: 'replace_file', title: refused.title };

  const unfinished = modules.filter((module) => wordsLeftIn(module) !== 0);
  const dueIn = ({ due_at }: ModuleRow) => (due_at ? due_at.getTime() - now : Infinity);
  const isSoon = (module: ModuleRow) => dueIn(module) >= 0 && dueIn(module) <= DUE_SOON_MS;
  const lastWritten = unfinished
    .filter(({ written_at }) => written_at !== null)
    .toSorted((a, b) => Number(b.written_at) - Number(a.written_at))[0];
  const module =
    unfinished.filter(isSoon).toSorted((a, b) => dueIn(a) - dueIn(b))[0] ??
    lastWritten ??
    unfinished[0];
  // A module without a target is only suggested until something is written in it.
  if (module && (module.word_target !== null || module.words === 0)) {
    return {
      kind: 'write',
      moduleId: module.id,
      title: module.title,
      wordsLeft: wordsLeftIn(module),
      dueAt: isSoon(module) ? (module.due_at?.toISOString() ?? null) : null,
      started: module.words > 0,
    };
  }
  const empty = outcomes.find(({ state, required }) => state === 'empty' && required);
  if (empty) return { kind: 'add_evidence', outcomeCode: empty.code, title: empty.title };
  return { kind: 'all_done' };
}

export class HomeService {
  readonly #database: Database;
  readonly #courses: CoursesService;

  constructor(database: Database, courses: CoursesService) {
    this.#database = database;
    this.#courses = courses;
  }

  async dashboard(identity: Identity): Promise<Dashboard> {
    const { userId } = identity;
    const pathway = await this.#courses.list(identity);
    const { outcomes, modules, evidence } = await this.#database.as(identity, async (trx) => ({
      outcomes: await outcomesOf(trx, userId).execute(),
      modules: await modulesOf(trx, userId).execute(),
      evidence: await evidenceOf(trx, userId).execute(),
    }));
    const byCourse: Map<string, OutcomeRow[]> = Map.groupBy(outcomes, ({ course }) => course);
    const isDone = (course: string) => isComplete(byCourse.get(course) ?? []);
    const current = currentCourse(modules, isDone);
    const now = Date.now();

    const stateOf = (code: string, enrolled: boolean): CourseState => {
      if (isDone(code)) return 'complete';
      if (code === current) return 'current';
      return enrolled ? 'joined' : 'later';
    };
    const courses = pathway.map(({ code, title, position, enrolled, outcomeCount }) => {
      return {
        code,
        title,
        position,
        state: stateOf(code, enrolled),
        outcomeCount,
        verifiedCount: (byCourse.get(code) ?? []).filter(isVerified).length,
      };
    });
    const place = courses.find(({ code }) => code === current);
    const here = {
      outcomes: byCourse.get(current ?? '') ?? [],
      modules: modules.filter(({ course }) => course === current),
      evidence: evidence.filter(({ course }) => course === current),
    };
    return {
      nextAction: place
        ? nextActionFor(here.modules, here.outcomes, evidence, now)
        : { kind: 'wait_for_course' },
      courses,
      current: place
        ? { code: place.code, ...this.#progress(here.outcomes, here.modules, here.evidence, now) }
        : null,
      readyForPortfolio: evidence
        .filter(({ verified_version }) => verified_version !== null)
        .slice(0, PORTFOLIO_LIMIT)
        .map(({ id, title }) => ({ id, title })),
    };
  }

  #progress(outcomes: OutcomeRow[], modules: ModuleRow[], evidence: EvidenceRow[], now: number) {
    const milestones = milestonesOf(outcomes);
    return {
      outcomes: outcomes.map(({ id, code, title, state }) => ({ id, code, title, state })),
      milestones,
      milestone: milestones.find(({ required, verified }) => verified < required)?.name ?? null,
      deadlines: modules
        .flatMap(({ title, due_at }) =>
          due_at && due_at.getTime() >= now ? [{ title, dueAt: due_at.toISOString() }] : [],
        )
        .toSorted((a, b) => a.dueAt.localeCompare(b.dueAt)),
      revisions: evidence
        .filter(({ status }) => status === 'revision_needed')
        .map(({ id, title }) => ({ id, title })),
      words: {
        written: sum(modules.map(({ words }) => words)),
        target: sum(modules.map(({ word_target }) => word_target ?? 0)),
        activeSeconds: sum(modules.map(({ active_seconds }) => active_seconds)),
      },
    };
  }

  async engagement(identity: Identity): Promise<Engagement> {
    const { goal, weeks, thisWeek, achievements, moments } = await this.#database.as(
      identity,
      async (trx) => ({
        goal: await trx
          .selectFrom('user_prefs')
          .where('user_id', '=', identity.userId)
          .select('weekly_goal_words')
          .executeTakeFirst(),
        weeks: await trx
          .selectFrom('engagement_weeks')
          .where('user_id', '=', identity.userId)
          .select([sql<string>`week_start::text`.as('week'), 'words', 'sessions'])
          .execute(),
        thisWeek: (await sql<{ week: string }>`SELECT ${THIS_WEEK}::text AS week`.execute(trx))
          .rows[0]?.week,
        ...(await this.#rewards(trx, identity.userId)),
      }),
    );
    if (thisWeek === undefined) throw new Error('The database did not say which week it is');
    const { weeks: streakWeeks, rested } = streakOf(
      weeks.filter(({ sessions }) => sessions > 0).map(({ week }) => week),
      thisWeek,
    );
    return {
      words: weeks.find(({ week }) => week === thisWeek)?.words ?? 0,
      goalWords: goal?.weekly_goal_words ?? DEFAULT_GOAL_WORDS,
      streakWeeks,
      rested,
      achievements,
      moments,
    };
  }

  /** So that each moment is celebrated once. */
  async celebrated(identity: Identity, keys: string[]): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { moments } = await this.#rewards(trx, identity.userId);
      await seeMoments(
        trx,
        identity.userId,
        moments.map(({ key }) => key).filter((key) => keys.includes(key)),
      );
    });
  }

  async #rewards(trx: Transaction<DB>, userId: string) {
    const outcomes = await outcomesOf(trx, userId).execute();
    const achievements = await earnAchievements(trx, userId, outcomes);
    return { achievements, moments: await momentsOf(trx, userId, outcomes, achievements) };
  }
}

/** The same as the default in the database. */
const DEFAULT_GOAL_WORDS = 1000;
