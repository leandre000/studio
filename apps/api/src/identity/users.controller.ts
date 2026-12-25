import { Controller, Inject, Req } from '@nestjs/common';
import { COURSE_CODES, ROLES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { PeopleService } from './people.service.ts';

const email = z.email().max(254);
const fullName = z.string().trim().min(1).max(200);
const roles = z
  .array(z.enum(ROLES))
  .min(1)
  .transform((list) => [...new Set(list)]);
const status = z.enum(['invited', 'active', 'locked', 'deactivated']);

const userId = z.strictObject({ id: z.uuid() });
const newUser = z.strictObject({
  email,
  fullName,
  roles,
  cohortId: z.uuid().optional(),
  /** What a student in the cohort follows. */
  courses: z.array(z.enum(COURSE_CODES)).default([]),
});
const newUsers = z.strictObject({
  /** Columns: name, email, role and, for students, courses. */
  csv: z.string().min(1).max(100_000),
  cohortId: z.uuid().optional(),
});
const invited = z.strictObject({ invited: z.int() });
const created = z.object({ id: z.uuid() });
const linksFor = z.union([
  z.strictObject({ userId: z.uuid() }),
  /** Everybody in it who has not accepted their invitation yet. */
  z.strictObject({ cohortId: z.uuid() }),
]);
const links = z.object({
  links: z.array(
    z.object({
      userId: z.uuid(),
      fullName: z.string(),
      kind: z.enum(['invitation', 'password']),
      link: z.url(),
    }),
  ),
});
const changes = z.strictObject({
  email: email.optional(),
  fullName: fullName.optional(),
  roles: roles.optional(),
  active: z.boolean().optional(),
});
const listQuery = z.strictObject({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: status.optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
const userList = z.object({
  users: z.array(
    z.object({
      id: z.uuid(),
      email: z.string(),
      fullName: z.string(),
      roles: z.array(z.enum(ROLES)),
      status,
      mfaEnabled: z.boolean(),
      lastLoginAt: z.iso.datetime().nullable(),
      cohorts: z.array(z.object({ id: z.uuid(), name: z.string() })),
      courses: z.array(z.object({ code: z.enum(COURSE_CODES), cohortId: z.uuid() })),
    }),
  ),
  nextCursor: z.uuid().nullable(),
});

@Controller()
export class UsersController {
  readonly #people: PeopleService;

  constructor(@Inject(PeopleService) people: PeopleService) {
    this.#people = people;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/users',
    summary: 'Everyone with an account, oldest first',
    access: 'users.manage',
    query: listQuery,
    response: userList,
  })
  async list(@Req() request: Request): Promise<z.infer<typeof userList>> {
    const { cursor, limit, status: wanted, search } = inputOf(request, 'query', listQuery);
    const { people, next } = await this.#people.list(callerOf(request).identity, {
      after: cursor,
      limit,
      status: wanted,
      search,
    });
    return { users: people, nextCursor: next };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/users',
    summary: 'Create an account and email its invitation, which works for 48 hours',
    access: 'users.manage',
    body: newUser,
    response: created,
    status: 201,
    errors: ['NOT_FOUND'],
  })
  async invite(@Req() request: Request): Promise<z.infer<typeof created>> {
    const { identity } = callerOf(request);
    const { cohortId, ...person } = inputOf(request, 'body', newUser);
    return { id: await this.#people.invite(identity, person, cohortId, request.ip) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/users/bulk-invite',
    summary: 'Invite everyone in a CSV file, or nobody if a line of it is wrong',
    access: 'users.manage',
    body: newUsers,
    response: invited,
    status: 201,
    errors: ['NOT_FOUND'],
  })
  async inviteList(@Req() request: Request): Promise<z.infer<typeof invited>> {
    const { identity } = callerOf(request);
    const { csv, cohortId } = inputOf(request, 'body', newUsers);
    return { invited: await this.#people.inviteList(identity, csv, cohortId, request.ip) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/users/:id/invitations',
    summary: 'Send the invitation again. The earlier link stops working',
    access: 'users.manage',
    params: userId,
    errors: ['NOT_FOUND'],
  })
  async inviteAgain(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', userId);
    await this.#people.renewInvitation(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/users/links',
    summary: 'New links to hand over: invitations, or a new password. Earlier links stop working',
    access: 'users.manage',
    body: linksFor,
    response: links,
    status: 201,
    errors: ['NOT_FOUND'],
  })
  async makeLinks(@Req() request: Request): Promise<z.infer<typeof links>> {
    const who = inputOf(request, 'body', linksFor);
    return { links: await this.#people.linksFor(callerOf(request).identity, who, request.ip) };
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/users/:id',
    summary: 'Change a name, roles, access or email address. A new address is verified first',
    access: 'users.manage',
    params: userId,
    body: changes,
    errors: ['NOT_FOUND'],
  })
  async change(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', userId);
    const { identity } = callerOf(request);
    await this.#people.change(identity, id, inputOf(request, 'body', changes), request.ip);
  }
}
