import { Controller, Inject, Req } from '@nestjs/common';
import {
  COURSE_CODES,
  EXERCISE_PROGRESS,
  FILE_TYPES,
  LIVE_MODES,
  LIVE_SCREENS,
  LIVE_STATUSES,
} from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { HostService } from './host.service.ts';

const byId = z.strictObject({ id: z.uuid() });
const created = z.strictObject({ id: z.uuid() });
const count = z.int().min(0);
const time = z.iso.datetime();

export const liveSession = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  /** Null when the session is for staff (FR-SLS-009). */
  classOf: z
    .strictObject({
      courseCode: z.enum(COURSE_CODES),
      moduleTitle: z.string(),
      cohortName: z.string(),
    })
    .nullable(),
  hostName: z.string(),
  /** Whether you can open the host console. */
  canRun: z.boolean(),
  mode: z.enum(LIVE_MODES),
  status: z.enum(LIVE_STATUSES),
  startsAt: time,
  startedAt: time.nullable(),
  endedAt: time.nullable(),
});
export const liveFile = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  fileType: z.enum(FILE_TYPES),
});
export const liveSlides = z.strictObject({ id: z.uuid(), title: z.string(), page: z.int() });

const choices = z.strictObject({
  /** Files of the lessons for staff, for a session that is for staff. */
  staffFiles: z.array(liveFile.extend({ track: z.string() })),
  /** The cohorts you look after, with the modules their students take. */
  cohorts: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      modules: z.array(
        z.strictObject({
          id: z.uuid(),
          title: z.string(),
          position: z.int(),
          courseCode: z.enum(COURSE_CODES),
        }),
      ),
    }),
  ),
});

const files = z.array(z.uuid()).max(20);
const newSession = z.strictObject({
  title: z.string().trim().min(1, 'Give it a title').max(200),
  /** Leave it out when the session is for staff. */
  for: z
    .strictObject({
      cohortId: z.uuid('Choose a cohort'),
      moduleId: z.uuid('Choose a module'),
    })
    .nullable(),
  startsAt: time,
  mode: z.enum(LIVE_MODES),
  resourceIds: files,
});
const change = z.strictObject({
  title: newSession.shape.title.optional(),
  startsAt: time.optional(),
  resourceIds: files.optional(),
  /** Only before it has started. */
  cancelled: z.literal(true).optional(),
});
const mode = z.strictObject({ mode: z.enum(LIVE_MODES) });
const screen = z.discriminatedUnion('show', [
  z.strictObject({ show: z.literal('blank') }),
  z.strictObject({ show: z.literal('summary') }),
  z.strictObject({ show: z.literal('spotlight'), userId: z.uuid() }),
  z.strictObject({
    show: z.literal('slides'),
    resourceId: z.uuid(),
    page: z.int().min(1).max(2000),
  }),
]);

const newExercise = z.strictObject({
  title: z.string().trim().min(1, 'Give it a title').max(200),
  prompt: z.string().trim().min(1, 'Say what to do').max(4000),
  resourceId: z.uuid().nullable(),
  wordTarget: z.int().min(1).max(100_000).nullable(),
  minutes: z.int().min(1).max(600).nullable(),
});
export const exerciseFacts = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  prompt: z.string(),
  file: liveFile.nullable(),
  wordTarget: z.int().nullable(),
  minutes: z.int().nullable(),
  openedAt: time.nullable(),
  closedAt: time.nullable(),
});

const console = z.strictObject({
  session: liveSession,
  screen: z.enum(LIVE_SCREENS),
  spotlightUserId: z.uuid().nullable(),
  slides: liveSlides.nullable(),
  files: z.array(liveFile),
  exercises: z.array(
    exerciseFacts.extend({
      counts: z.strictObject({ not_started: count, writing: count, done: count }),
    }),
  ),
  /** How many students could join. Null when the session is for staff. */
  expected: count.nullable(),
  participants: z.array(
    z.strictObject({
      userId: z.uuid(),
      fullName: z.string(),
      number: z.int(),
      joinedAt: time,
      /** Whether the studio is open on their device now. */
      here: z.boolean(),
      sharing: z.boolean(),
      showsName: z.boolean(),
      /** With the exercise that is open, or else the last one. */
      progress: z.enum(EXERCISE_PROGRESS).nullable(),
    }),
  ),
  /** Codes that still work, or whose screen is still connected. */
  codes: z.array(z.strictObject({ id: z.uuid(), createdAt: time, opened: z.boolean() })),
});
const code = z.strictObject({
  id: z.uuid(),
  /** Shown once. It opens one screen, within ten minutes. */
  code: z.string(),
  expiresAt: time,
});

export type LiveSession = z.infer<typeof liveSession>;
export type LiveChoices = z.infer<typeof choices>;
export type NewSession = z.infer<typeof newSession>;
export type SessionChange = z.infer<typeof change>;
export type ScreenChoice = z.infer<typeof screen>;
export type NewExercise = z.infer<typeof newExercise>;
export type ExerciseFacts = z.infer<typeof exerciseFacts>;
export type LiveConsole = z.infer<typeof console>;
export type ScreenCode = z.infer<typeof code>;

/** For whoever hosts a live session, the course leads of the cohort, and administrators. */
@Controller()
export class HostController {
  readonly #host: HostService;

  constructor(@Inject(HostService) host: HostService) {
    this.#host = host;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/choices',
    summary: 'The cohorts and modules you can hold a live session for',
    access: 'live.host',
    response: choices,
    errors: ['FEATURE_DISABLED'],
  })
  async choices(@Req() request: Request): Promise<LiveChoices> {
    return this.#host.choices(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions',
    summary: 'Plan a live session for a cohort',
    access: 'live.host',
    body: newSession,
    status: 201,
    response: created,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async create(@Req() request: Request): Promise<z.infer<typeof created>> {
    const body = inputOf(request, 'body', newSession);
    return { id: await this.#host.create(callerOf(request).identity, body) };
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/live/sessions/:id',
    summary: 'Change the title, time or files of a session, or cancel it',
    access: 'live.host',
    params: byId,
    body: change,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async change(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#host.change(callerOf(request).identity, id, inputOf(request, 'body', change));
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/start',
    summary: 'Let the students join',
    access: 'live.host',
    params: byId,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async start(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#host.start(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/end',
    summary: 'End the session. Every class screen goes off, and no code works any more',
    access: 'live.host',
    params: byId,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async end(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#host.end(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/live/sessions/:id/console',
    summary: 'Everything the host sees: who is here, how far they are, and the class screen',
    access: 'live.host',
    params: byId,
    response: console,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async console(@Req() request: Request): Promise<LiveConsole> {
    const { id } = inputOf(request, 'params', byId);
    return this.#host.console(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/mode',
    summary: 'Switch between working alone and following the slides',
    access: 'live.host',
    params: byId,
    body: mode,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async mode(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { mode: wanted } = inputOf(request, 'body', mode);
    await this.#host.switchMode(callerOf(request).identity, id, wanted);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/screen',
    summary: 'Choose what the class screen shows. A student is shown only while sharing',
    access: 'live.host',
    params: byId,
    body: screen,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE', 'SHARE_NOT_CONSENTED'],
  })
  async screen(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const choice = inputOf(request, 'body', screen);
    await this.#host.show(callerOf(request).identity, id, choice, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/exercises',
    summary: 'Prepare an exercise. Students see it once it is opened',
    access: 'live.host',
    params: byId,
    body: newExercise,
    status: 201,
    response: created,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async addExercise(@Req() request: Request): Promise<z.infer<typeof created>> {
    const { id } = inputOf(request, 'params', byId);
    const body = inputOf(request, 'body', newExercise);
    return { id: await this.#host.addExercise(callerOf(request).identity, id, body) };
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/live/exercises/:id',
    summary: 'Open an exercise for the class, or close it. One is open at a time',
    access: 'live.host',
    params: byId,
    body: z.strictObject({ open: z.boolean() }),
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async openExercise(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { open } = inputOf(request, 'body', z.strictObject({ open: z.boolean() }));
    await this.#host.openExercise(callerOf(request).identity, id, open);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/live/sessions/:id/projection-token',
    summary: 'A code that shows the class screen on a computer where nobody signs in',
    access: 'live.project',
    params: byId,
    status: 201,
    response: code,
    rateLimits: [{ by: 'account', limit: 30, windowSeconds: 3600 }],
    errors: ['FEATURE_DISABLED', 'NOT_FOUND', 'LIVE_NOT_ACTIVE'],
  })
  async issueCode(@Req() request: Request): Promise<ScreenCode> {
    const { id } = inputOf(request, 'params', byId);
    return this.#host.issueCode(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/live/projection-tokens/:id',
    summary: 'Take a code back. Its screen goes off',
    access: 'live.project',
    params: byId,
    errors: ['FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async revokeCode(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#host.revokeCode(callerOf(request).identity, id, request.ip);
  }
}
