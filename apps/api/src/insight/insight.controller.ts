import { Controller, Inject, Req } from '@nestjs/common';
import { COURSE_CODES, MILESTONES, OUTCOME_STATES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { AnalyticsService } from './analytics.service.ts';
import { HEALTHS } from './health.ts';
import { StudentsService } from './students.service.ts';

const count = z.int().min(0);
const time = z.iso.datetime();
const studentId = z.strictObject({ id: z.uuid() });

const course = z.strictObject({
  enrollmentId: z.uuid(),
  code: z.enum(COURSE_CODES),
  title: z.string(),
  required: count,
  verified: count,
  /** Nothing required means that it is not part of this course. */
  milestones: z.array(
    z.strictObject({ name: z.enum(MILESTONES), required: count, verified: count }),
  ),
});
const student = z.strictObject({
  id: z.uuid(),
  fullName: z.string(),
  cohorts: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
  health: z.enum(HEALTHS),
  /** The worst first. Empty for somebody who is on track. */
  reasons: z.array(
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('quiet'), days: count }),
      z.strictObject({ kind: z.literal('old_requests'), count }),
      z.strictObject({ kind: z.literal('late'), days: count }),
    ]),
  ),
  /** Changes that were asked for and not sent yet. */
  openRequests: count,
  waitingForReview: count,
  /** Comments that the student says are dealt with, for staff to look at. */
  toCheck: count,
  lastWroteAt: time.nullable(),
  courses: z.array(course),
});
const roster = z.strictObject({ students: z.array(student) });

const profile = student.extend({
  outcomes: z.array(
    z.strictObject({
      id: z.uuid(),
      course: z.enum(COURSE_CODES),
      code: z.string(),
      title: z.string(),
      state: z.enum(OUTCOME_STATES),
    }),
  ),
  workbooks: z.array(
    z.strictObject({
      id: z.uuid(),
      course: z.enum(COURSE_CODES),
      title: z.string(),
      wordCount: count,
      wordTarget: count.nullable(),
      updatedAt: time,
      toCheck: count,
    }),
  ),
  /** Evidence that was not sent for review yet, the newest first. */
  drafts: z.array(
    z.strictObject({ id: z.uuid(), title: z.string(), isOpenToClassmates: z.boolean() }),
  ),
  /** Whether you decide if classmates can read a draft. */
  mayOpenDrafts: z.boolean(),
  /** What was sent and decided, the newest first. */
  history: z.array(
    z.strictObject({
      kind: z.enum(['sent', 'verified', 'revision_requested']),
      /** The review it belongs to. */
      reviewId: z.uuid(),
      title: z.string(),
      versionNo: z.int(),
      at: time,
      /** The member of staff, for a decision. */
      by: z.string().nullable(),
    }),
  ),
});

const filter = z.strictObject({
  cohort: z.uuid().optional(),
  course: z.enum(COURSE_CODES).optional(),
  weeks: z.coerce.number().int().min(1).max(52).default(8),
});
const hours = z.number().nullable();
const counted = z.strictObject({
  targetHours: z.number(),
  /** Whether time at weekends is left out of all hours here (FR-REV-006). */
  weekendsPaused: z.boolean(),
  /** First answers in these weeks. */
  averageHours: hours,
  answered: count,
  weeks: z.array(z.strictObject({ startsOn: z.iso.date(), averageHours: hours, answered: count })),
  waiting: count,
  words: count,
  files: count,
  courses: z.array(
    z.strictObject({
      code: z.enum(COURSE_CODES),
      title: z.string(),
      students: count,
      completed: count,
      required: count,
      verified: count,
    }),
  ),
  /** Everyone for those who hand out reviews, and only yourself for reviewers. */
  reviewers: z.array(
    z.strictObject({
      id: z.uuid(),
      fullName: z.string(),
      averageHours: hours,
      waiting: count,
      /** Decisions about work that had come back with a change. */
      revisionsClosed: count,
      verified: count,
    }),
  ),
});

export type Roster = z.infer<typeof roster>;
export type RosterStudent = z.infer<typeof student>;
export type StudentProfile = z.infer<typeof profile>;
export type AnalyticsFilter = z.infer<typeof filter>;
export type Analytics = z.infer<typeof counted>;

@Controller()
export class InsightController {
  readonly #students: StudentsService;
  readonly #analytics: AnalyticsService;

  constructor(
    @Inject(StudentsService) students: StudentsService,
    @Inject(AnalyticsService) analytics: AnalyticsService,
  ) {
    this.#students = students;
    this.#analytics = analytics;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/students',
    summary: 'The students of your cohorts by name, how they are doing, and why',
    access: 'workbook.read_student',
    response: roster,
  })
  async roster(@Req() request: Request): Promise<Roster> {
    return { students: await this.#students.list(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/students/:id',
    summary: 'One student of your cohorts: outcomes, workbooks and what was decided',
    access: 'workbook.read_student',
    params: studentId,
    response: profile,
    errors: ['NOT_FOUND'],
  })
  async profile(@Req() request: Request): Promise<StudentProfile> {
    const { id } = inputOf(request, 'params', studentId);
    return this.#students.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/analytics',
    summary: 'Response times, output and coverage in your cohorts',
    access: 'analytics.read',
    query: filter,
    response: counted,
  })
  async analytics(@Req() request: Request): Promise<Analytics> {
    return this.#analytics.read(callerOf(request).identity, inputOf(request, 'query', filter));
  }
}
