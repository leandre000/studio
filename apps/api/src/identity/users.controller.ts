import { Controller, Inject, Req } from '@nestjs/common';
import { ROLES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { IdentityService } from './identity.service.ts';

const newUser = z.strictObject({
  email: z.email().max(254),
  fullName: z.string().trim().min(1).max(200),
  roles: z
    .array(z.enum(ROLES))
    .min(1)
    .transform((roles) => [...new Set(roles)]),
});
const created = z.object({ id: z.uuid() });

@Controller()
export class UsersController {
  readonly #identity: IdentityService;

  constructor(@Inject(IdentityService) identity: IdentityService) {
    this.#identity = identity;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/users',
    summary: 'Create an account and email its invitation, which works for 48 hours',
    access: 'users.manage',
    body: newUser,
    response: created,
    status: 201,
  })
  async invite(@Req() request: Request): Promise<z.infer<typeof created>> {
    const { identity } = callerOf(request);
    const id = await this.#identity.invite(identity, inputOf(request, 'body', newUser), request.ip);
    return { id };
  }
}
