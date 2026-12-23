import { Controller, Inject, Req } from '@nestjs/common';
import { COMMENT_STATES, COURSE_CODES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { message } from '../review/review.controller.ts';
import { CommentsService } from './comments.service.ts';

const idParams = z.strictObject({ id: z.uuid() });
const body = z.string().trim().min(1, 'Write something first').max(4_000);

/** The words a comment is about, and those just before them. The page finds the place again. */
const place = {
  sectionId: z.uuid(),
  /** Empty when it is about the whole section. */
  quote: z.string().max(1_000, 'Choose a shorter part of the text'),
  quoteBefore: z.string().max(100),
};
const newComment = z.strictObject({ ...place, body });
const reply = z.strictObject({ body });
const change = z.strictObject({
  /** A student can say `addressed`. The other two are for staff. */
  state: z.enum(COMMENT_STATES),
});
const threads = z.strictObject({
  /** You may begin one, and settle what others began. */
  mayComment: z.boolean(),
  threads: z.array(
    z.strictObject({
      id: z.uuid(),
      ...place,
      state: z.enum(COMMENT_STATES),
      /** The comment itself, and the answers. */
      messages: z.array(message),
    }),
  ),
});
const students = z.strictObject({
  /** By name. Somebody on two courses is there twice. */
  students: z.array(
    z.strictObject({
      enrollmentId: z.uuid(),
      fullName: z.string(),
      courseCode: z.enum(COURSE_CODES),
      courseTitle: z.string(),
      workbooks: z.array(
        z.strictObject({
          id: z.uuid(),
          title: z.string(),
          wordCount: z.int(),
          wordTarget: z.int().nullable(),
          updatedAt: z.iso.datetime(),
          /** Comments that the student says are dealt with, for staff to look at. */
          toCheck: z.int(),
        }),
      ),
    }),
  ),
});

export type NewWorkbookComment = z.infer<typeof newComment>;
export type WorkbookComments = z.infer<typeof threads>;
export type StudentWorkbooks = z.infer<typeof students>;

@Controller()
export class CommentsController {
  readonly #comments: CommentsService;

  constructor(@Inject(CommentsService) comments: CommentsService) {
    this.#comments = comments;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/students/workbooks',
    summary: 'The students of your cohorts, and what they have written',
    access: 'workbook.read_student',
    response: students,
  })
  async students(@Req() request: Request): Promise<StudentWorkbooks> {
    return this.#comments.students(callerOf(request).identity);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/workbooks/:id/comments',
    summary: 'What was said beside the text of a workbook, the oldest first',
    access: 'signed-in',
    params: idParams,
    response: threads,
    errors: ['NOT_FOUND'],
  })
  async list(@Req() request: Request): Promise<WorkbookComments> {
    const { id } = inputOf(request, 'params', idParams);
    return this.#comments.list(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/workbooks/:id/comments',
    summary: 'Comment on a part of a workbook of a student in your cohort',
    access: 'workbook.comment',
    params: idParams,
    body: newComment,
    response: idParams,
    rateLimits: [{ by: 'account', limit: 120, windowSeconds: 3600 }],
    errors: ['NOT_FOUND'],
  })
  async add(@Req() request: Request): Promise<z.infer<typeof idParams>> {
    const { id } = inputOf(request, 'params', idParams);
    const comment = inputOf(request, 'body', newComment);
    return { id: await this.#comments.add(callerOf(request).identity, id, comment) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/workbook-comments/:id/replies',
    summary: 'Answer a comment beside a workbook, as the student or their staff',
    access: 'signed-in',
    params: idParams,
    body: reply,
    rateLimits: [{ by: 'account', limit: 60, windowSeconds: 3600 }],
    errors: ['NOT_FOUND'],
  })
  async reply(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', idParams);
    await this.#comments.reply(
      callerOf(request).identity,
      id,
      inputOf(request, 'body', reply).body,
    );
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/workbook-comments/:id',
    summary: 'Say that a comment is dealt with, or as staff, settle it or open it again',
    access: 'signed-in',
    params: idParams,
    body: change,
    errors: ['NOT_FOUND', 'FORBIDDEN'],
  })
  async change(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', idParams);
    await this.#comments.setState(
      callerOf(request).identity,
      id,
      inputOf(request, 'body', change).state,
    );
  }
}
