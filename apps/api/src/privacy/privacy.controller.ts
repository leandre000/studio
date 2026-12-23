import { Controller, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { PrivacyService } from './privacy.service.ts';

const userId = z.strictObject({ id: z.uuid() });
const personExport = z.object({
  /** What the studio holds about them, ready to be saved as JSON. */
  data: z.record(z.string(), z.unknown()),
  /** Their files, each with its place in the export. The links work for an hour. */
  files: z.array(z.object({ name: z.string(), url: z.url() })),
});
export type PersonExport = z.infer<typeof personExport>;

@Controller()
export class PrivacyController {
  readonly #privacy: PrivacyService;

  constructor(@Inject(PrivacyService) privacy: PrivacyService) {
    this.#privacy = privacy;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/users/:id/export',
    summary: 'Everything the studio holds about one person',
    access: 'users.manage',
    params: userId,
    response: personExport,
    errors: ['NOT_FOUND'],
  })
  async export(@Req() request: Request): Promise<PersonExport> {
    const { id } = inputOf(request, 'params', userId);
    return this.#privacy.export(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/users/:id',
    summary: 'Erase a person, their work and their files. This cannot be undone',
    access: 'users.manage',
    params: userId,
    errors: ['NOT_FOUND'],
  })
  async erase(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', userId);
    await this.#privacy.erase(callerOf(request).identity, id, request.ip);
  }
}
