import { Controller, Inject, Req } from '@nestjs/common';
import { COURSE_CODES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { artifactDetail } from '../evidence/evidence.controller.ts';
import { callerOf } from '../request-context.ts';
import { PeersService } from './peers.service.ts';
import { message } from './review.controller.ts';

const artifactId = z.strictObject({ id: z.uuid() });
const setting = z.strictObject({ enabled: z.boolean() });
const about = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  courseCode: z.enum(COURSE_CODES),
  /** Whose draft it is. */
  student: z.string(),
  /** Whether you have said something about it. */
  answered: z.boolean(),
});
const drafts = z.strictObject({
  /** At most 50, the oldest first. */
  drafts: z.array(about),
});
const draft = about.extend({
  artifact: artifactDetail,
  /** Your own. What others said is for the writer. */
  messages: z.array(message),
});
const part = z.string().trim().max(1_200);
const feedback = z.strictObject({
  works: part.min(1, 'Say one thing that works'),
  change: part.min(1, 'Say one thing you would change'),
  question: part,
});

export type PeerDraft = z.infer<typeof about>;
export type OpenPeerDraft = z.infer<typeof draft>;
export type PeerFeedback = z.infer<typeof feedback>;

@Controller()
export class PeersController {
  readonly #peers: PeersService;

  constructor(@Inject(PeersService) peers: PeersService) {
    this.#peers = peers;
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/artifacts/:id/peer-review',
    summary: 'Let classmates read one draft and give feedback on it, or stop that',
    access: 'peer_review.enable',
    params: artifactId,
    body: setting,
    errors: ['NOT_FOUND', 'FORBIDDEN', 'CONFLICT_REVISION'],
  })
  async open(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', artifactId);
    const { enabled } = inputOf(request, 'body', setting);
    await this.#peers.open(callerOf(request).identity, id, enabled, request.ip);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/peer-drafts',
    summary: 'Drafts of classmates that you can give feedback on now',
    access: 'peer_review.give',
    response: drafts,
  })
  async list(@Req() request: Request): Promise<z.infer<typeof drafts>> {
    return { drafts: await this.#peers.list(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/peer-drafts/:id',
    summary: 'One draft of a classmate, and what you said about it',
    access: 'peer_review.give',
    params: artifactId,
    response: draft,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<OpenPeerDraft> {
    const { id } = inputOf(request, 'params', artifactId);
    return this.#peers.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/peer-drafts/:id/feedback',
    summary: 'Tell a classmate what works and what you would change. This sets Peer Reviewed',
    access: 'peer_review.give',
    params: artifactId,
    body: feedback,
    rateLimits: [{ by: 'account', limit: 30, windowSeconds: 3600 }],
    errors: ['NOT_FOUND'],
  })
  async give(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', artifactId);
    await this.#peers.give(callerOf(request).identity, id, inputOf(request, 'body', feedback));
  }
}
