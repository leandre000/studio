import { Controller, Inject, Req } from '@nestjs/common';
import { ARTIFACT_STATUSES, COURSE_CODES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { FeedbackService } from './feedback.service.ts';
import { message } from './review.controller.ts';

const artifactId = z.strictObject({ id: z.uuid() });
const submission = z.strictObject({
  /** What changed, or what the reviewer should look at. */
  note: z.string().trim().max(2_000),
});
const thread = z.strictObject({
  artifactId: z.uuid(),
  title: z.string(),
  courseCode: z.enum(COURSE_CODES),
  status: z.enum(ARTIFACT_STATUSES),
  /** Something was said that you have not opened. */
  unread: z.boolean(),
  messages: z.array(message),
});
const feedback = z.strictObject({
  /** One for each piece of evidence that somebody wrote about, the newest first. */
  threads: z.array(thread),
});
const comment = z.strictObject({
  artifactId: z.uuid(),
  body: z.string().trim().min(1, 'Write something first').max(4_000),
});

export type Feedback = z.infer<typeof feedback>;
export type NewComment = z.infer<typeof comment>;

@Controller()
export class FeedbackController {
  readonly #feedback: FeedbackService;

  constructor(@Inject(FeedbackService) service: FeedbackService) {
    this.#feedback = service;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/artifacts/:id/submit',
    summary: 'Send your evidence for review, for the first time or again',
    access: 'evidence.upload',
    params: artifactId,
    body: submission,
    errors: ['NOT_FOUND', 'ALREADY_VERIFIED_LOCKED', 'PREREQUISITE_UNMET'],
  })
  async submit(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', artifactId);
    const { note } = inputOf(request, 'body', submission);
    await this.#feedback.submit(callerOf(request).identity, id, note);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/me/feedback',
    summary: 'Everything staff wrote about your evidence, and your answers',
    access: 'evidence.upload',
    response: feedback,
  })
  async list(@Req() request: Request): Promise<Feedback> {
    return this.#feedback.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/comments',
    summary: 'Answer in a conversation about evidence, as its owner or their staff',
    access: 'signed-in',
    body: comment,
    rateLimits: [{ by: 'account', limit: 60, windowSeconds: 3600 }],
    errors: ['NOT_FOUND'],
  })
  async reply(@Req() request: Request): Promise<void> {
    await this.#feedback.reply(callerOf(request).identity, inputOf(request, 'body', comment));
  }
}
