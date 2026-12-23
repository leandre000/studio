import { Controller, Inject, Req } from '@nestjs/common';
import { COURSE_CODES, MILESTONES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { rubricRows } from '../rubric.ts';
import { CoursesService } from './courses.service.ts';

const courseCode = z.enum(COURSE_CODES);

/** Codes have a space, which addresses write as a dash: RES-101. */
const params = z.strictObject({
  code: z
    .string()
    .regex(/^[A-Z]{3}-\d{3}$/)
    .transform((code) => code.replace('-', ' ')),
});

const summary = z.strictObject({
  code: courseCode,
  title: z.string(),
  position: z.int(),
  enrolled: z.boolean(),
  outcomeCount: z.int(),
});

const pathway = z.strictObject({ courses: z.array(summary) });

const detail = summary.extend({
  prerequisites: z.array(z.strictObject({ code: courseCode, title: z.string() })),
  modules: z.array(
    z.strictObject({
      id: z.uuid(),
      position: z.int(),
      title: z.string(),
      wordTarget: z.int().nullable(),
      dueAt: z.iso.datetime().nullable(),
      realWorldLens: z.string().nullable(),
      outcomes: z.array(
        z.strictObject({
          id: z.uuid(),
          code: z.string(),
          title: z.string(),
          /** What the student will be able to do. */
          description: z.string(),
          rubric: rubricRows,
          required: z.boolean(),
          milestone: z.enum(MILESTONES),
        }),
      ),
    }),
  ),
});

export type Pathway = z.infer<typeof pathway>;
export type CourseDetail = z.infer<typeof detail>;

@Controller()
export class CoursesController {
  readonly #courses: CoursesService;

  constructor(@Inject(CoursesService) courses: CoursesService) {
    this.#courses = courses;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/courses',
    summary: 'The six courses in order, and which of them you have joined',
    access: 'signed-in',
    response: pathway,
  })
  async list(@Req() request: Request): Promise<Pathway> {
    return { courses: await this.#courses.list(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/courses/:code',
    summary: 'One course, with its modules, outcomes and deadlines',
    access: 'signed-in',
    params,
    response: detail,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<CourseDetail> {
    const { code } = inputOf(request, 'params', params);
    return this.#courses.read(callerOf(request).identity, code);
  }
}
