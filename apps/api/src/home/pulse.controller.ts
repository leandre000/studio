import { Controller, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { PulseService } from './pulse.service.ts';

const win = z.strictObject({
  enrollmentId: z.uuid(),
  outcomeId: z.uuid(),
  firstName: z.string(),
  course: z.string(),
  outcome: z.string(),
  verifiedAt: z.iso.datetime(),
  isMine: z.boolean(),
  /** Only on your own, so that nobody compares. */
  cheers: z.int().min(0).nullable(),
  isCheered: z.boolean(),
});
const pulse = z.strictObject({
  /** The course lead of one of your cohorts has opened it. */
  isOpen: z.boolean(),
  /** You have said yes. */
  isOn: z.boolean(),
  /** The newest first. */
  wins: z.array(win),
});
export type Pulse = z.infer<typeof pulse>;

const cheer = z.strictObject({
  enrollmentId: z.uuid(),
  outcomeId: z.uuid(),
  cheers: z.boolean(),
});

const cohortId = z.strictObject({ id: z.uuid() });
const opening = z.strictObject({ isOpen: z.boolean() });
const cohortList = z.strictObject({
  cohorts: z.array(z.strictObject({ id: z.uuid(), name: z.string(), isOpen: z.boolean() })),
});
export type PulseCohorts = z.infer<typeof cohortList>;

@Controller()
export class PulseController {
  readonly #pulse: PulseService;

  constructor(@Inject(PulseService) service: PulseService) {
    this.#pulse = service;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/me/pulse',
    summary: 'Good news from your cohort, of those who share theirs',
    access: 'pulse.read',
    response: pulse,
  })
  async read(@Req() request: Request): Promise<Pulse> {
    return this.#pulse.read(callerOf(request).identity);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/me/pulse/cheers',
    summary: 'Cheer somebody on, or take it back',
    access: 'pulse.read',
    body: cheer,
    errors: ['NOT_FOUND'],
  })
  async cheer(@Req() request: Request): Promise<void> {
    await this.#pulse.cheer(callerOf(request).identity, inputOf(request, 'body', cheer));
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/pulse/cohorts',
    summary: 'The cohorts you can open Pulse for',
    access: 'pulse.open',
    response: cohortList,
  })
  async cohorts(@Req() request: Request): Promise<PulseCohorts> {
    return { cohorts: await this.#pulse.cohorts(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/cohorts/:id/pulse',
    summary: 'Open Pulse for a cohort, or close it for everybody at once',
    access: 'pulse.open',
    params: cohortId,
    body: opening,
    errors: ['NOT_FOUND'],
  })
  async open(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', cohortId);
    const { isOpen } = inputOf(request, 'body', opening);
    await this.#pulse.open(callerOf(request).identity, id, isOpen, request.ip);
  }
}
