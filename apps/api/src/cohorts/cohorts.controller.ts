import { Controller, Inject, Req } from '@nestjs/common';
import { COHORT_STAFF_ROLES, COURSE_CODES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { CohortsService } from './cohorts.service.ts';

const cohortId = z.strictObject({ id: z.uuid() });
const memberId = z.strictObject({ id: z.uuid(), userId: z.uuid() });

const staffPlace = z.strictObject({ id: z.uuid(), role: z.enum(COHORT_STAFF_ROLES) });

const cohort = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date().nullable(),
  students: z.int(),
  staff: z.array(staffPlace),
});
const cohortList = z.strictObject({
  cohorts: z.array(cohort),
  /** Everyone who could look after a cohort, once for each role. */
  staff: z.array(staffPlace.extend({ fullName: z.string() })),
});
export type CohortList = z.infer<typeof cohortList>;

const facts = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    startsOn: z.iso.date(),
    endsOn: z.iso.date().nullable(),
  })
  .refine(({ startsOn, endsOn }) => endsOn === null || endsOn >= startsOn, {
    path: ['endsOn'],
    error: 'This is before the first day',
  });
const staffChoice = z.strictObject({ staff: z.array(staffPlace).max(200) });
const courses = z.array(z.enum(COURSE_CODES)).min(1, 'Choose at least one course');
const courseChoice = z.strictObject({ courses });
const classChoice = z.strictObject({
  courses,
  students: z.array(z.uuid()).min(1, 'Choose at least one student').max(500),
});
const created = z.strictObject({ id: z.uuid() });

@Controller()
export class CohortsController {
  readonly #cohorts: CohortsService;

  constructor(@Inject(CohortsService) cohorts: CohortsService) {
    this.#cohorts = cohorts;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/cohorts',
    summary: 'Every cohort, newest first, and the staff who could look after one',
    access: 'cohort.assign_staff',
    response: cohortList,
  })
  async list(@Req() request: Request): Promise<CohortList> {
    return this.#cohorts.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/cohorts',
    summary: 'Make a cohort',
    access: 'cohort.assign_staff',
    body: facts,
    response: created,
    status: 201,
  })
  async create(@Req() request: Request): Promise<z.infer<typeof created>> {
    const { identity } = callerOf(request);
    return {
      id: await this.#cohorts.create(identity, inputOf(request, 'body', facts), request.ip),
    };
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/cohorts/:id',
    summary: 'Change the name or the dates of a cohort',
    access: 'cohort.assign_staff',
    params: cohortId,
    body: facts,
    errors: ['NOT_FOUND'],
  })
  async change(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', cohortId);
    const { identity } = callerOf(request);
    await this.#cohorts.change(identity, id, inputOf(request, 'body', facts), request.ip);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/cohorts/:id/staff',
    summary: 'Choose who looks after a cohort. Whoever is left out loses access at once',
    access: 'cohort.assign_staff',
    params: cohortId,
    body: staffChoice,
    errors: ['NOT_FOUND'],
  })
  async setStaff(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', cohortId);
    const { staff } = inputOf(request, 'body', staffChoice);
    await this.#cohorts.setStaff(callerOf(request).identity, id, staff, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/cohorts/:id/students',
    summary: 'Put many students on courses in this cohort, or nobody if one cannot join',
    access: 'users.manage',
    params: cohortId,
    body: classChoice,
    errors: ['NOT_FOUND'],
  })
  async placeStudents(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', cohortId);
    const { courses: chosen, students } = inputOf(request, 'body', classChoice);
    await this.#cohorts.placeStudents(
      callerOf(request).identity,
      { cohortId: id, students, courses: chosen },
      request.ip,
    );
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/cohorts/:id/students/:userId',
    summary: 'Put a student on courses in this cohort. Their work moves with them',
    access: 'users.manage',
    params: memberId,
    body: courseChoice,
    errors: ['NOT_FOUND'],
  })
  async placeStudent(@Req() request: Request): Promise<void> {
    const { id, userId } = inputOf(request, 'params', memberId);
    const { courses: chosen } = inputOf(request, 'body', courseChoice);
    await this.#cohorts.placeStudents(
      callerOf(request).identity,
      { cohortId: id, students: [userId], courses: chosen },
      request.ip,
    );
  }
}
