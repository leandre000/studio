import { Controller, Inject, Req } from '@nestjs/common';
import type { Source } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { SourcesService } from './sources.service.ts';

const sourceId = z.strictObject({ id: z.uuid() });
const line = (most: number) => z.string().trim().max(most);
const details = z.strictObject({
  authors: z.array(line(200).min(1)).min(1, 'Say who wrote it').max(50),
  year: z.int().min(1000, 'Use four digits').max(2100, 'Use four digits').nullable(),
  title: line(500).min(1, 'Give the title'),
  publishedIn: line(300),
  url: z.url({ protocol: /^https?$/, error: 'Use a whole address, with https://' }).nullable(),
});
const source = z.strictObject({ id: z.uuid(), ...details.shape, url: z.string().nullable() });
const list = z.strictObject({ sources: z.array(source) });

export type SourceDetails = z.infer<typeof details>;

@Controller()
export class SourcesController {
  readonly #sources: SourcesService;

  constructor(@Inject(SourcesService) sources: SourcesService) {
    this.#sources = sources;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/sources',
    summary: 'Everything you can cite, the newest first',
    access: 'workbook.edit',
    response: list,
  })
  async list(@Req() request: Request): Promise<{ sources: Source[] }> {
    return { sources: await this.#sources.list(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/sources',
    summary: 'Add something to cite',
    access: 'workbook.edit',
    body: details,
    response: sourceId,
  })
  async add(@Req() request: Request): Promise<{ id: string }> {
    const id = await this.#sources.add(
      callerOf(request).identity,
      inputOf(request, 'body', details),
    );
    return { id };
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/sources/:id',
    summary: 'Correct a source',
    access: 'workbook.edit',
    params: sourceId,
    body: details,
    errors: ['NOT_FOUND'],
  })
  async change(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', sourceId);
    await this.#sources.change(callerOf(request).identity, id, inputOf(request, 'body', details));
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/sources/:id',
    summary: 'Remove a source. Citations of it stay in the text',
    access: 'workbook.edit',
    params: sourceId,
    errors: ['NOT_FOUND'],
  })
  async remove(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', sourceId);
    await this.#sources.remove(callerOf(request).identity, id);
  }
}
