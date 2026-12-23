import { Controller, Inject, Req } from '@nestjs/common';
import {
  COURSE_CODES,
  FILE_TYPES,
  MAX_RESOURCE_MB,
  REJECTIONS,
  RESOURCE_KINDS,
  VERSION_STATES,
} from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { ResourcesService } from './resources.service.ts';

const resourceId = z.strictObject({ id: z.uuid() });
const newResource = z
  .strictObject({
    title: z.string().trim().min(1, 'Give it a title').max(200),
    kind: z.enum(RESOURCE_KINDS),
    moduleId: z.uuid('Choose a module').optional(),
    /** Instead of a module: a track for staff. */
    trackId: z.uuid().optional(),
    file: z.strictObject({
      name: z.string().trim().min(1).max(200),
      size: z
        .int()
        .positive('This file is empty')
        .max(MAX_RESOURCE_MB * 1024 * 1024, `Files can be up to ${MAX_RESOURCE_MB} MB`),
    }),
  })
  .refine(({ moduleId, trackId }) => (moduleId === undefined) !== (trackId === undefined), {
    path: ['moduleId'],
    error: 'Choose a module',
  });
const slot = z.strictObject({
  id: z.uuid(),
  /** Send the file here with PUT, within five minutes. */
  url: z.url(),
  expiresAt: z.iso.datetime(),
});

const resource = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  kind: z.enum(RESOURCE_KINDS),
  fileType: z.enum(FILE_TYPES),
  size: z.int(),
  /** Everybody but the person who added it only gets files that are ready. */
  state: z.enum(VERSION_STATES),
  rejectedReason: z.enum(REJECTIONS).nullable(),
  courseCode: z.enum(COURSE_CODES),
  /** Set when the module belongs to a version that new students no longer start on. */
  earlierVersion: z.int().nullable(),
  moduleId: z.uuid(),
  moduleTitle: z.string(),
  modulePosition: z.int(),
  canRemove: z.boolean(),
  createdAt: z.iso.datetime(),
});
const listQuery = z.strictObject({ moduleId: z.uuid().optional() });
const list = z.strictObject({
  uploadsOpen: z.boolean(),
  /** True where files are not scanned, so only made-up ones may be used. */
  testDataOnly: z.boolean(),
  maxMegabytes: z.int(),
  resources: z.array(resource),
});
const linkQuery = z.strictObject({
  /** For a page that shows the file, instead of one that saves it. PDF files only. */
  show: z.enum(['true']).optional(),
});
const link = z.strictObject({ url: z.url() });

export type NewResource = z.infer<typeof newResource>;
export type ResourceSlot = z.infer<typeof slot>;
export type ResourceList = z.infer<typeof list>;

@Controller()
export class ResourcesController {
  readonly #resources: ResourcesService;

  constructor(@Inject(ResourcesService) resources: ResourcesService) {
    this.#resources = resources;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/resources',
    summary: 'Teaching files, for staff and for students who have joined the course',
    access: 'signed-in',
    query: listQuery,
    response: list,
  })
  async list(@Req() request: Request): Promise<ResourceList> {
    const { moduleId } = inputOf(request, 'query', listQuery);
    return this.#resources.list(callerOf(request).identity, moduleId);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/resources/upload-slot',
    summary: 'Describe a teaching file, and get a link to send it to',
    access: 'resource.manage',
    body: newResource,
    response: slot,
    rateLimits: [{ by: 'account', limit: 60, windowSeconds: 3600 }],
    errors: ['FILE_REJECTED', 'FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async start(@Req() request: Request): Promise<ResourceSlot> {
    const body = inputOf(request, 'body', newResource);
    return this.#resources.start(callerOf(request).identity, body);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/resources/:id/confirm',
    summary: 'Say that the file has been sent, so that it can be checked',
    access: 'resource.manage',
    params: resourceId,
    errors: ['NOT_FOUND'],
  })
  async confirm(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', resourceId);
    await this.#resources.confirm(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/resources/:id/download-url',
    summary: 'A link to the file that works for five minutes',
    access: 'signed-in',
    params: resourceId,
    query: linkQuery,
    response: link,
    errors: ['NOT_FOUND', 'FEATURE_DISABLED'],
  })
  async download(@Req() request: Request): Promise<z.infer<typeof link>> {
    const { id } = inputOf(request, 'params', resourceId);
    const { show } = inputOf(request, 'query', linkQuery);
    const { identity } = callerOf(request);
    return { url: await this.#resources.download(identity, id, show !== undefined) };
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/resources/:id',
    summary: 'Take a file away. The person who added it can, and an administrator',
    access: 'resource.manage',
    params: resourceId,
    errors: ['NOT_FOUND'],
  })
  async remove(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', resourceId);
    await this.#resources.remove(callerOf(request).identity, id, request.ip);
  }
}
