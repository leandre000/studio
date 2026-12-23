import { Controller, Inject, Req } from '@nestjs/common';
import { MATURITIES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { WorkbookService } from './workbook.service.ts';

const workbookId = z.strictObject({ id: z.uuid() });
const sectionId = workbookId.extend({ sectionId: z.uuid() });
const versionId = sectionId.extend({ versionId: z.uuid() });

const newWorkbook = z.strictObject({ moduleId: z.uuid() });
/** The revision a change is based on. An older one than the server has is refused. */
const revision = z.int().min(0);
const change = z.strictObject({
  revision,
  contentMd: z.string().max(100_000, 'This section is too long to save. Split it up').optional(),
  maturity: z.enum(MATURITIES).optional(),
  /** Keeps both the text it replaces and the new one as versions, after a conflict. */
  keepBoth: z.boolean().optional(),
});
const restore = z.strictObject({ revision });

const person = z.strictObject({ id: z.uuid(), fullName: z.string() });
const about = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  courseCode: z.string(),
  wordTarget: z.int().nullable(),
  wordCount: z.int(),
  activeSeconds: z.int(),
  updatedAt: z.iso.datetime(),
});
const assignment = z.strictObject({ reviewerId: z.uuid().nullable() });
const assigned = z.strictObject({
  /** The newest first. */
  sections: z.array(
    z.strictObject({
      id: z.uuid(),
      workbookId: z.uuid(),
      title: z.string(),
      moduleTitle: z.string(),
      courseCode: z.string(),
      student: z.string(),
      wordCount: z.int(),
      assignedAt: z.iso.datetime(),
    }),
  ),
});
const list = z.strictObject({ workbooks: z.array(about) });
const saved = z.strictObject({
  revision,
  wordCount: z.int(),
  maturity: z.enum(MATURITIES),
  updatedAt: z.iso.datetime(),
});
const section = saved.extend({
  id: z.uuid(),
  position: z.int(),
  title: z.string(),
  contentMd: z.string(),
  /** Somebody who reads this section besides the staff of the cohort. For those who decide it. */
  reviewer: person.nullable(),
});
const workbook = about.extend({
  mine: z.boolean(),
  /** Whether you decide who else reads a section. */
  mayAssign: z.boolean(),
  student: z.string(),
  sections: z.array(section),
});
const version = z.strictObject({
  id: z.uuid(),
  revision,
  wordCount: z.int(),
  createdAt: z.iso.datetime(),
});
const versions = z.strictObject({ versions: z.array(version) });
const versionText = version.extend({ contentMd: z.string() });

export type WorkbookSummary = z.infer<typeof about>;
export type WorkbookDetail = z.infer<typeof workbook>;
export type AssignedSection = z.infer<typeof assigned>['sections'][number];
export type SectionChange = z.infer<typeof change>;
export type Saved = z.infer<typeof saved>;
export type Version = z.infer<typeof version>;
export type VersionText = z.infer<typeof versionText>;

@Controller()
export class WorkbookController {
  readonly #workbooks: WorkbookService;

  constructor(@Inject(WorkbookService) workbooks: WorkbookService) {
    this.#workbooks = workbooks;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/workbooks',
    summary: 'Your own workbooks, the one you worked on last first',
    access: 'workbook.edit',
    response: list,
  })
  async list(@Req() request: Request): Promise<z.infer<typeof list>> {
    return { workbooks: await this.#workbooks.list(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/workbooks',
    summary: 'Open your workbook for a module. The first time, this makes it',
    access: 'workbook.edit',
    body: newWorkbook,
    response: workbookId,
    errors: ['NOT_FOUND'],
  })
  async open(@Req() request: Request): Promise<z.infer<typeof workbookId>> {
    const { moduleId } = inputOf(request, 'body', newWorkbook);
    return { id: await this.#workbooks.open(callerOf(request).identity, moduleId) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/workbooks/:id',
    summary: 'A workbook with its sections: your own, or one of a student you look after',
    access: 'signed-in',
    params: workbookId,
    response: workbook,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<WorkbookDetail> {
    const { id } = inputOf(request, 'params', workbookId);
    return this.#workbooks.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/workbook-sections/assigned',
    summary: 'Sections that you were given to read, whatever cohort they are from',
    access: 'workbook.comment',
    response: assigned,
  })
  async assigned(@Req() request: Request): Promise<z.infer<typeof assigned>> {
    return { sections: await this.#workbooks.assigned(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/workbooks/:id/sections/:sectionId/reviewer',
    summary: 'Give one section to somebody else of the staff, or take it back',
    access: 'review.assign',
    params: sectionId,
    body: assignment,
    errors: ['NOT_FOUND', 'FORBIDDEN'],
  })
  async assign(@Req() request: Request): Promise<void> {
    await this.#workbooks.assign(
      callerOf(request).identity,
      inputOf(request, 'params', sectionId),
      inputOf(request, 'body', assignment).reviewerId,
      request.ip,
    );
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/workbooks/:id/sections/:sectionId',
    summary: 'Save a section. Refused if it was changed somewhere else since `revision`',
    access: 'workbook.edit',
    params: sectionId,
    body: change,
    response: saved,
    errors: ['NOT_FOUND', 'CONFLICT_REVISION'],
  })
  async save(@Req() request: Request): Promise<Saved> {
    return this.#workbooks.save(
      callerOf(request).identity,
      inputOf(request, 'params', sectionId),
      inputOf(request, 'body', change),
    );
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/workbooks/:id/sections/:sectionId/versions',
    summary: 'Earlier versions of a section of your own, newest first',
    access: 'workbook.edit',
    params: sectionId,
    response: versions,
  })
  async versions(@Req() request: Request): Promise<z.infer<typeof versions>> {
    const params = inputOf(request, 'params', sectionId);
    return { versions: await this.#workbooks.versions(callerOf(request).identity, params) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/workbooks/:id/sections/:sectionId/versions/:versionId',
    summary: 'What an earlier version said',
    access: 'workbook.edit',
    params: versionId,
    response: versionText,
    errors: ['NOT_FOUND'],
  })
  async version(@Req() request: Request): Promise<VersionText> {
    const params = inputOf(request, 'params', versionId);
    return this.#workbooks.version(callerOf(request).identity, params);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/workbooks/:id/sections/:sectionId/versions/:versionId/restore',
    summary: 'Go back to an earlier version. What is there now is kept as a version too',
    access: 'workbook.edit',
    params: versionId,
    body: restore,
    response: saved,
    errors: ['NOT_FOUND', 'CONFLICT_REVISION'],
  })
  async restore(@Req() request: Request): Promise<Saved> {
    return this.#workbooks.restore(
      callerOf(request).identity,
      inputOf(request, 'params', versionId),
      inputOf(request, 'body', restore).revision,
    );
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/workbooks/:id/heartbeat',
    summary: 'Say that you are typing, to measure how long you write',
    access: 'workbook.edit',
    params: workbookId,
    errors: ['NOT_FOUND'],
  })
  async heartbeat(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', workbookId);
    await this.#workbooks.heartbeat(callerOf(request).identity, id);
  }
}
