import { Controller, Inject, Req } from '@nestjs/common';
import { LIVE_SCREENS, LIVE_STATUSES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { ProjectionService } from './projection.service.ts';

const byId = z.strictObject({ id: z.uuid() });
const typed = z.strictObject({ code: z.string().trim().min(1, 'Type the code').max(20) });
const opened = z.strictObject({
  sessionId: z.uuid(),
  /** Send it as `x-projection-token`. It shows this one screen, and nothing else. */
  token: z.string(),
});
const count = z.int().min(0);
/** All there is about the class. No names, unless a student chose to show their first name. */
const projection = z.strictObject({
  title: z.string(),
  status: z.enum(LIVE_STATUSES),
  show: z.enum(LIVE_SCREENS),
  spotlight: z
    .strictObject({
      number: z.int(),
      firstName: z.string().nullable(),
      /** Null until the first words arrive. */
      contentMd: z.string().nullable(),
      updatedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  slides: z.strictObject({ id: z.uuid(), page: z.int() }).nullable(),
  exercise: z
    .strictObject({
      title: z.string(),
      prompt: z.string(),
      counts: z.strictObject({ not_started: count, writing: count, done: count }),
    })
    .nullable(),
});
const link = z.strictObject({ url: z.url() });

export type OpenedScreen = z.infer<typeof opened>;
export type Projection = z.infer<typeof projection>;

const tokenOf = (request: Request): string => request.get('x-projection-token') ?? '';

@Controller()
export class ProjectionController {
  readonly #projection: ProjectionService;

  constructor(@Inject(ProjectionService) service: ProjectionService) {
    this.#projection = service;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/projection',
    summary: 'Turn a code from the host into the class screen on this computer. It works once',
    access: 'public',
    body: typed,
    rateLimits: [{ by: 'address', limit: 20, windowSeconds: 600 }],
    response: opened,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async open(@Req() request: Request): Promise<OpenedScreen> {
    const { code } = inputOf(request, 'body', typed);
    return this.#projection.open(code);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/projection',
    summary: 'What the class screen shows now, for a computer that was opened with a code',
    access: 'public',
    response: projection,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async withToken(@Req() request: Request): Promise<Projection> {
    return this.#projection.withToken(tokenOf(request));
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/projection/slides',
    summary: 'A link to the slides that the class screen shows now',
    access: 'public',
    response: link,
    rateLimits: [{ by: 'address', limit: 120, windowSeconds: 600 }],
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async slides(@Req() request: Request): Promise<z.infer<typeof link>> {
    return { url: await this.#projection.slides(tokenOf(request)) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/sessions/:id/projection',
    summary: 'The same class screen, for the host who is signed in',
    access: 'live.project',
    params: byId,
    response: projection,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async forHost(@Req() request: Request): Promise<Projection> {
    const { id } = inputOf(request, 'params', byId);
    return this.#projection.forHost(callerOf(request).identity, id);
  }
}
