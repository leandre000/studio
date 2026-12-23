import { Controller, Inject, Req } from '@nestjs/common';
import { COURSE_CODES, MAX_MODULES, MAX_OUTCOMES, MILESTONES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { rubricRows } from '../rubric.ts';
import { BuilderService } from './builder.service.ts';

const versionId = z.strictObject({ id: z.uuid() });
const courseCode = z.enum(COURSE_CODES);
const status = z.enum(['draft', 'published', 'retired']);

const list = z.strictObject({
  courses: z.array(
    z.strictObject({
      code: courseCode,
      title: z.string(),
      mayEdit: z.boolean(),
      /** Newest first. */
      versions: z.array(
        z.strictObject({
          id: z.uuid(),
          versionNo: z.int(),
          status,
          students: z.int(),
          modules: z.int(),
          publishedAt: z.iso.datetime().nullable(),
        }),
      ),
    }),
  ),
});
export type CourseVersions = z.infer<typeof list>;

const outcome = z.strictObject({
  title: z.string().trim().max(120),
  description: z.string().trim().max(300),
  required: z.boolean(),
  milestone: z.enum(MILESTONES),
  rubric: rubricRows,
});
/** Unfinished work can be saved. Only publishing needs everything filled in. */
const content = z.strictObject({
  prerequisites: z.array(courseCode).max(COURSE_CODES.length),
  modules: z
    .array(
      z.strictObject({
        /** Chosen by the page, so that saving twice does not make two. */
        id: z.uuid(),
        title: z.string().trim().max(120),
        wordTarget: z.int().min(1).max(100_000).nullable(),
        dueAt: z.iso.datetime({ offset: true }).nullable(),
        realWorldLens: z.string().trim().max(300).nullable(),
        outcomes: z.array(outcome).max(MAX_OUTCOMES),
      }),
    )
    .max(MAX_MODULES)
    .refine((modules) => new Set(modules.map(({ id }) => id)).size === modules.length, {
      error: 'A module is in the list twice',
    }),
});
export type CourseContent = z.infer<typeof content>;

const revision = z.strictObject({ revision: z.int().min(0) });
const change = content.extend(revision.shape);
export type CourseChange = z.infer<typeof change>;

const detail = change.extend({
  id: z.uuid(),
  code: courseCode,
  title: z.string(),
  versionNo: z.int(),
  status,
  mayEdit: z.boolean(),
  /** Where students are now. They stay there. */
  students: z.array(z.strictObject({ versionNo: z.int(), count: z.int() })),
});
export type CourseVersion = z.infer<typeof detail>;

const newDraft = z.strictObject({ course: courseCode });
const created = z.strictObject({ id: z.uuid() });

@Controller()
export class BuilderController {
  readonly #builder: BuilderService;

  constructor(@Inject(BuilderService) builder: BuilderService) {
    this.#builder = builder;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/course-versions',
    summary: 'Every course with its versions, and whether you may change it',
    access: 'course.edit',
    response: list,
  })
  async list(@Req() request: Request): Promise<CourseVersions> {
    return this.#builder.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/course-versions',
    summary: 'Start the next version of a course, or carry on with its draft',
    access: 'course.edit',
    body: newDraft,
    response: created,
    status: 201,
    errors: ['FORBIDDEN'],
  })
  async start(@Req() request: Request): Promise<z.infer<typeof created>> {
    const { course } = inputOf(request, 'body', newDraft);
    return { id: await this.#builder.start(callerOf(request).identity, course, request.ip) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/course-versions/:id',
    summary: 'One version of a course, with its rubrics',
    access: 'course.edit',
    params: versionId,
    response: detail,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<CourseVersion> {
    const { id } = inputOf(request, 'params', versionId);
    return this.#builder.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/course-versions/:id',
    summary: 'Save a draft as a whole',
    access: 'course.edit',
    params: versionId,
    body: change,
    response: revision,
    errors: ['NOT_FOUND', 'FORBIDDEN', 'CONFLICT_REVISION'],
  })
  async save(@Req() request: Request): Promise<z.infer<typeof revision>> {
    const { id } = inputOf(request, 'params', versionId);
    const body = inputOf(request, 'body', change);
    return { revision: await this.#builder.save(callerOf(request).identity, id, body) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/course-versions/:id/publish',
    summary: 'Publish a draft. New students start on it, and the others stay where they are',
    access: 'course.edit',
    params: versionId,
    body: revision,
    status: 204,
    errors: ['NOT_FOUND', 'FORBIDDEN', 'CONFLICT_REVISION'],
  })
  async publish(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', versionId);
    const body = inputOf(request, 'body', revision);
    await this.#builder.publish(callerOf(request).identity, id, body.revision, request.ip);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/course-versions/:id',
    summary: 'Throw a draft away',
    access: 'course.edit',
    params: versionId,
    status: 204,
    errors: ['NOT_FOUND', 'FORBIDDEN'],
  })
  async discard(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', versionId);
    await this.#builder.discard(callerOf(request).identity, id, request.ip);
  }
}
