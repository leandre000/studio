import { Controller, Inject, Req } from '@nestjs/common';
import {
  ARTIFACT_STATUSES,
  COMMENT_KINDS,
  COMMENT_STATES,
  COURSE_CODES,
  REVIEW_ACTIONS,
  STANDINGS,
} from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { artifactDetail } from '../evidence/evidence.controller.ts';
import { callerOf } from '../request-context.ts';
import { rubricRows } from '../rubric.ts';
import { ReviewService } from './review.service.ts';

const itemId = z.strictObject({ id: z.uuid() });
const person = z.strictObject({ id: z.uuid(), fullName: z.string() });

export const message = z.strictObject({
  id: z.uuid(),
  mine: z.boolean(),
  /** From the person whose evidence it is. */
  byStudent: z.boolean(),
  /** The name of a member of staff, or of a classmate. */
  author: z.string().nullable(),
  kind: z.enum(COMMENT_KINDS),
  state: z.enum(COMMENT_STATES),
  body: z.string(),
  createdAt: z.iso.datetime(),
});

const item = z.strictObject({
  id: z.uuid(),
  student: person,
  title: z.string(),
  status: z.enum(ARTIFACT_STATUSES),
  courseCode: z.enum(COURSE_CODES),
  courseTitle: z.string(),
  /** Where its first outcome is. The queue is grouped by this. */
  module: z.strictObject({ id: z.uuid(), position: z.int(), title: z.string() }),
  outcomes: z.array(z.strictObject({ code: z.string(), title: z.string() })),
  versionNo: z.int(),
  submittedAt: z.iso.datetime(),
  /** When staff first answered, which stops the clock. */
  answeredAt: z.iso.datetime().nullable(),
  standing: z.enum(STANDINGS),
  /** Until the time to answer is over. Below zero, it is over. */
  minutesLeft: z.int(),
  assignee: person.nullable(),
});

const queueQuery = z.strictObject({
  whose: z.enum(['mine', 'all']).default('all'),
  /** `waiting`: nobody has answered. `answered`: there is feedback, but no decision. */
  state: z.enum(['open', 'waiting', 'answered', 'decided']).default('open'),
  course: z.enum(COURSE_CODES).optional(),
  module: z.uuid().optional(),
  standing: z.enum(['at_risk', 'late']).optional(),
  /** Part of a student's name. */
  student: z.string().trim().max(100).optional(),
  sort: z.enum(['oldest', 'newest', 'student']).default('oldest'),
});
const queue = z.strictObject({
  /** At most 100. The filters find the others. */
  items: z.array(item),
  found: z.int(),
  /** Without any filter. */
  open: z.strictObject({ mine: z.int(), all: z.int() }),
  weekendsCount: z.boolean(),
});
const review = item.extend({
  note: z.string(),
  decidedAt: z.iso.datetime().nullable(),
  artifact: artifactDetail,
  messages: z.array(message),
  mayAssign: z.boolean(),
  /** What to look for, in the order of `outcomes`. */
  criteria: z.array(z.strictObject({ description: z.string(), rubric: rubricRows })),
});

const MAX_BODY = 4_000;
const MAX_BATCH = 50;
const answer = z.strictObject({
  action: z.enum(REVIEW_ACTIONS),
  message: z.string().trim().max(MAX_BODY),
});
/** The version that was looked at. */
const versionNo = z.int().positive();
const saysEnough = ({ action, message: text }: z.infer<typeof answer>) =>
  action === 'verify' || text !== '';
const TOO_LITTLE = { path: ['message'], error: 'Write what the student should know' };
const decision = answer.extend({ versionNo }).refine(saysEnough, TOO_LITTLE);
const batch = answer
  .extend({ items: z.array(itemId.extend({ versionNo })).min(1).max(MAX_BATCH) })
  .refine(saysEnough, TOO_LITTLE);
const batchResult = z.strictObject({
  /** These could not be decided, for example because somebody else was faster. */
  refused: z.array(itemId.extend({ reason: z.string() })),
});
const assignment = z.strictObject({ assigneeId: z.uuid().nullable() });
const staff = z.strictObject({
  staff: z.array(person.extend({ openReviews: z.int() })),
});

export type Message = z.infer<typeof message>;
export type QueueQuery = z.infer<typeof queueQuery>;
export type Queue = z.infer<typeof queue>;
export type Review = z.infer<typeof review>;
export type Decision = z.infer<typeof decision>;
export type Batch = z.infer<typeof batch>;
export type BatchResult = z.infer<typeof batchResult>;
export type ReviewStaff = z.infer<typeof staff>;

@Controller()
export class ReviewController {
  readonly #reviews: ReviewService;

  constructor(@Inject(ReviewService) reviews: ReviewService) {
    this.#reviews = reviews;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/review/queue',
    summary: 'Evidence that waits for a decision, in your cohorts or given to you',
    access: 'review.decide',
    query: queueQuery,
    response: queue,
  })
  async queue(@Req() request: Request): Promise<Queue> {
    return this.#reviews.queue(callerOf(request).identity, inputOf(request, 'query', queueQuery));
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/review/items/:id',
    summary: 'One review: the evidence, and what was said about it',
    access: 'review.decide',
    params: itemId,
    response: review,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<Review> {
    const { id } = inputOf(request, 'params', itemId);
    return this.#reviews.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/review/items/:id/decision',
    summary: 'Verify, ask for a change, or leave feedback',
    access: 'review.decide',
    params: itemId,
    body: decision,
    errors: ['NOT_FOUND', 'FORBIDDEN', 'CONFLICT_REVISION'],
  })
  async decide(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', itemId);
    const body = inputOf(request, 'body', decision);
    await this.#reviews.decide(callerOf(request).identity, id, body, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/review/batch',
    summary: 'The same decision and note for several pieces of work',
    access: 'review.decide',
    body: batch,
    response: batchResult,
  })
  async decideAll(@Req() request: Request): Promise<BatchResult> {
    const body = inputOf(request, 'body', batch);
    return this.#reviews.decideAll(callerOf(request).identity, body, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/review/items/:id/assign',
    summary: 'Give a review to somebody, or to nobody in particular',
    access: 'review.assign',
    params: itemId,
    body: assignment,
    errors: ['NOT_FOUND', 'FORBIDDEN', 'CONFLICT_REVISION'],
  })
  async assign(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', itemId);
    const { assigneeId } = inputOf(request, 'body', assignment);
    await this.#reviews.assign(callerOf(request).identity, id, assigneeId, request.ip);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/review/staff',
    summary: 'Who can be given a review, and how many each person has',
    access: 'review.assign',
    response: staff,
  })
  async staff(@Req() request: Request): Promise<ReviewStaff> {
    return { staff: await this.#reviews.staff(callerOf(request).identity) };
  }
}
