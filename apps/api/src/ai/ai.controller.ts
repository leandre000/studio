import { Controller } from '@nestjs/common';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';

const status = z.object({ enabled: z.literal(false) });

/** The only AI address in v1.x. */
@Controller()
export class AiController {
  @Endpoint({
    method: 'GET',
    path: '/api/v1/ai/status',
    summary: 'Is AI switched on? Always no in this version',
    access: 'ai.enable',
    response: status,
  })
  status(): z.infer<typeof status> {
    return { enabled: false };
  }
}
