import { Controller, Inject, Req } from '@nestjs/common';
import { EDITABLE_EMAILS } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { studioSettings } from './settings.ts';
import { SettingsService } from './settings.service.ts';

const answer = z.strictObject({
  settings: studioSettings,
  /** How each email reads when nobody has changed it. */
  usualEmails: z.record(
    z.enum(EDITABLE_EMAILS),
    z.strictObject({ subject: z.string(), text: z.string() }),
  ),
});
export type SettingsAnswer = z.infer<typeof answer>;

@Controller()
export class SettingsController {
  readonly #settings: SettingsService;

  constructor(@Inject(SettingsService) settings: SettingsService) {
    this.#settings = settings;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/settings',
    summary: 'Review times, health rules, file limits and email wording',
    access: 'settings.manage',
    response: answer,
  })
  async read(@Req() request: Request): Promise<SettingsAnswer> {
    return this.#settings.read(callerOf(request).identity);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/settings',
    summary: 'Change the settings. They count from the next request on',
    access: 'settings.manage',
    body: studioSettings,
  })
  async save(@Req() request: Request): Promise<void> {
    await this.#settings.save(
      callerOf(request).identity,
      inputOf(request, 'body', studioSettings),
      request.ip,
    );
  }
}
