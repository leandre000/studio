import { Controller, Inject, Req } from '@nestjs/common';
import {
  ACHIEVEMENTS,
  COURSE_CODES,
  MILESTONES,
  MOMENT_KINDS,
  OUTCOME_STATES,
} from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { HomeService } from './home.service.ts';

const count = z.int().min(0);
const outcome = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  title: z.string(),
  state: z.enum(OUTCOME_STATES),
});

const nextAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('wait_for_course') }),
  z.strictObject({
    kind: z.literal('revise'),
    title: z.string(),
    outcomeCode: z.string().nullable(),
  }),
  z.strictObject({ kind: z.literal('replace_file'), title: z.string() }),
  z.strictObject({
    kind: z.literal('write'),
    moduleId: z.uuid(),
    title: z.string(),
    /** Null when the module has no target. */
    wordsLeft: count.nullable(),
    /** Only when it is close. */
    dueAt: z.iso.datetime().nullable(),
    started: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('add_evidence'), outcomeCode: z.string(), title: z.string() }),
  z.strictObject({ kind: z.literal('all_done') }),
]);

const dashboard = z.strictObject({
  nextAction,
  /** The six courses, and how far each one is. */
  courses: z.array(
    z.strictObject({
      code: z.enum(COURSE_CODES),
      title: z.string(),
      position: z.int(),
      state: z.enum(['later', 'joined', 'current', 'complete']),
      outcomeCount: count,
      verifiedCount: count,
    }),
  ),
  /** The course the student is working on. */
  current: z
    .strictObject({
      code: z.enum(COURSE_CODES),
      outcomes: z.array(outcome),
      milestones: z.array(
        z.strictObject({ name: z.enum(MILESTONES), verified: count, required: count }),
      ),
      /** Null once all are done. */
      milestone: z.enum(MILESTONES).nullable(),
      deadlines: z.array(z.strictObject({ title: z.string(), dueAt: z.iso.datetime() })),
      revisions: z.array(z.strictObject({ id: z.uuid(), title: z.string() })),
      words: z.strictObject({ written: count, target: count, activeSeconds: count }),
    })
    .nullable(),
  /** Verified evidence, newest first. */
  readyForPortfolio: z.array(z.strictObject({ id: z.uuid(), title: z.string() })),
});

const engagement = z.strictObject({
  words: count,
  goalWords: count,
  streakWeeks: count,
  /** This term's rest week has been used. */
  rested: z.boolean(),
  /** All there are, with when each was earned. */
  achievements: z.array(
    z.strictObject({ code: z.enum(ACHIEVEMENTS), earnedAt: z.iso.datetime().nullable() }),
  ),
  /** What has not been celebrated yet, the biggest first. */
  moments: z.array(
    z.strictObject({
      key: z.string(),
      kind: z.enum(MOMENT_KINDS),
      /** A title, or the code of a milestone or an achievement. */
      name: z.string(),
      course: z.enum(COURSE_CODES).nullable(),
    }),
  ),
});

const seen = z.strictObject({ moments: z.array(z.string().max(100)).min(1).max(500) });

export type Dashboard = z.infer<typeof dashboard>;
export type Engagement = z.infer<typeof engagement>;

@Controller()
export class HomeController {
  readonly #home: HomeService;

  constructor(@Inject(HomeService) home: HomeService) {
    this.#home = home;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/me/dashboard',
    summary: 'What to do next, and how far your courses are',
    access: 'workbook.edit',
    response: dashboard,
  })
  async dashboard(@Req() request: Request): Promise<Dashboard> {
    return this.#home.dashboard(callerOf(request).identity);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/me/engagement',
    summary: 'Your writing week, achievements and what to celebrate. Only you can see it',
    access: 'workbook.edit',
    response: engagement,
  })
  async engagement(@Req() request: Request): Promise<Engagement> {
    return this.#home.engagement(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/me/celebrations',
    summary: 'Say which moments have been celebrated, so that they are not shown again',
    access: 'workbook.edit',
    body: seen,
  })
  async celebrated(@Req() request: Request): Promise<void> {
    const { moments } = inputOf(request, 'body', seen);
    await this.#home.celebrated(callerOf(request).identity, moments);
  }
}
