import { Controller, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { exerciseFacts, liveFile, liveSession, liveSlides } from './host.controller.ts';
import { LiveService } from './live.service.ts';

const byId = z.strictObject({ id: z.uuid() });
const list = z.strictObject({
  /** At most 200, the newest first. */
  sessions: z.array(liveSession),
});
const view = z.strictObject({
  session: liveSession,
  /** Null until you join. */
  me: z
    .strictObject({
      number: z.int(),
      sharing: z.boolean(),
      showsName: z.boolean(),
      /** Whether the class screen shows what you write, now. */
      shown: z.boolean(),
    })
    .nullable(),
  /** Where the host is, while everybody follows the slides. */
  slides: liveSlides.nullable(),
  files: z.array(liveFile),
  /** The one that is open, or else the last one. */
  exercise: exerciseFacts
    .extend({
      /** You said that you are done. */
      done: z.boolean(),
      /** Your answer is this section of your workbook. Null until you start, and for staff. */
      answer: z.strictObject({ workbookId: z.uuid(), sectionId: z.uuid() }).nullable(),
    })
    .nullable(),
});
const share = z.strictObject({ showName: z.boolean() });
const frame = z.strictObject({ contentMd: z.string() });
const answer = z.strictObject({ workbookId: z.uuid(), sectionId: z.uuid() });
const done = z.strictObject({ done: z.boolean() });

export type LiveList = z.infer<typeof list>;
export type LiveView = z.infer<typeof view>;
export type Answer = z.infer<typeof answer>;

const LIVE = ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'] as const;

@Controller()
export class LiveController {
  readonly #live: LiveService;

  constructor(@Inject(LiveService) live: LiveService) {
    this.#live = live;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/sessions',
    summary: 'Live sessions that you host or can join. Empty while live sessions are turned off',
    access: 'live.join',
    response: list,
  })
  async list(@Req() request: Request): Promise<LiveList> {
    return { sessions: await this.#live.list(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/sessions/:id',
    summary: 'A session as a student sees it: the exercise, the slides, and whether you are shown',
    access: 'live.join',
    params: byId,
    response: view,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<LiveView> {
    const { id } = inputOf(request, 'params', byId);
    return this.#live.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/join',
    summary: 'Join a session of your cohort. Nothing of yours is shown to anybody',
    access: 'live.join',
    params: byId,
    errors: [...LIVE],
  })
  async join(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#live.join(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/leave',
    summary: 'Leave, which also stops sharing',
    access: 'live.join',
    params: byId,
    errors: ['FEATURE_DISABLED'],
  })
  async leave(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#live.leave(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/share',
    summary: 'Agree that the host may show what you write in the exercise on the class screen',
    access: 'live.join',
    params: byId,
    body: share,
    errors: [...LIVE],
  })
  async share(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { showName } = inputOf(request, 'body', share);
    await this.#live.share(callerOf(request).identity, id, showName);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/live/sessions/:id/share',
    summary: 'Stop sharing. The class screen goes blank if you were on it',
    access: 'live.join',
    params: byId,
    errors: ['FEATURE_DISABLED'],
  })
  async stop(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#live.stop(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/live/sessions/:id/state',
    summary: 'What you write now, for the class screen. Refused unless you are shown and share',
    access: 'live.join',
    params: byId,
    body: frame,
    // Once a second, and a little more after a pause.
    rateLimits: [{ by: 'account', limit: 80, windowSeconds: 60 }],
    errors: [...LIVE, 'SHARE_NOT_CONSENTED'],
  })
  async state(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { contentMd } = inputOf(request, 'body', frame);
    await this.#live.state(callerOf(request).identity, id, contentMd);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/exercises/:id/answer',
    summary: 'Start an exercise. Your answer becomes a section of your workbook for the module',
    access: 'workbook.edit',
    params: byId,
    response: answer,
    errors: [...LIVE],
  })
  async answer(@Req() request: Request): Promise<Answer> {
    const { id } = inputOf(request, 'params', byId);
    return this.#live.answer(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/live/exercises/:id/done',
    summary: 'Say that you are done with an exercise, or that you go on',
    access: 'live.join',
    params: byId,
    body: done,
    errors: [...LIVE],
  })
  async done(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { done: isDone } = inputOf(request, 'body', done);
    await this.#live.done(callerOf(request).identity, id, isDone);
  }
}
