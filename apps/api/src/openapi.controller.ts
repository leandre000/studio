import { Controller, Inject } from '@nestjs/common';
import { z } from 'zod';
import type { Config } from './config.ts';
import { Endpoint } from './endpoint.ts';
import { Problem } from './problem.ts';
import { API_DOCUMENT, CONFIG } from './tokens.ts';

@Controller()
export class OpenApiController {
  readonly #config: Config;
  readonly #document: () => object;

  constructor(@Inject(CONFIG) config: Config, @Inject(API_DOCUMENT) document: () => object) {
    this.#config = config;
    this.#document = document;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/openapi.json',
    summary: 'This API, described in OpenAPI 3.1',
    access: 'public',
    response: z.looseObject({ openapi: z.string() }),
  })
  document(): object {
    // Hidden in production until administrators can sign in and read it there.
    if (this.#config.NODE_ENV === 'production') throw new Problem('NOT_FOUND');
    return this.#document();
  }
}
