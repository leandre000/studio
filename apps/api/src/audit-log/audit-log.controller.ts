import { Controller, Inject, Req } from '@nestjs/common';
import { AUDIT_GROUPS, type AuditGroup } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { AuditLogService } from './audit-log.service.ts';

const filter = z.strictObject({
  /** A day in Rwanda. */
  day: z.iso.date().optional(),
  group: z.enum(Object.keys(AUDIT_GROUPS) as [AuditGroup, ...AuditGroup[]]).optional(),
  /** A whole ID, or the end of one, which is what the page shows. */
  about: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[0-9a-f-]{4,36}$/, 'Give at least the last 4 characters of an ID')
    .optional(),
});
export type AuditFilter = z.infer<typeof filter>;
const query = filter.extend({
  before: z
    .string()
    .regex(/^\d{1,18}$/)
    .optional(),
});

const entry = z.strictObject({
  id: z.string(),
  at: z.iso.datetime(),
  action: z.string(),
  actorId: z.uuid().nullable(),
  targetType: z.string().nullable(),
  targetId: z.uuid().nullable(),
});
const page = z.strictObject({
  entries: z.array(entry),
  /** Where the next page starts, or null at the end. */
  next: z.string().nullable(),
});
export type AuditPage = z.infer<typeof page>;

@Controller()
export class AuditLogController {
  readonly #log: AuditLogService;

  constructor(@Inject(AuditLogService) log: AuditLogService) {
    this.#log = log;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/audit-log',
    summary: 'Who did what, newest first. IDs only, never names',
    access: 'audit.read',
    query,
    response: page,
  })
  async list(@Req() request: Request): Promise<AuditPage> {
    const { before, ...wanted } = inputOf(request, 'query', query);
    return this.#log.list(callerOf(request).identity, wanted, before);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/audit-log/export',
    summary: 'The newest entries at once, up to 10,000. This is an entry of its own',
    access: 'audit.read',
    body: filter,
    response: page,
  })
  async export(@Req() request: Request): Promise<AuditPage> {
    return this.#log.export(
      callerOf(request).identity,
      inputOf(request, 'body', filter),
      request.ip,
    );
  }
}
