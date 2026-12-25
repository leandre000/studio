import { Controller, Inject, Req } from '@nestjs/common';
import {
  FILE_TYPES,
  MAX_LESSON_FILES,
  MAX_LESSONS,
  MAX_OPTIONS,
  MAX_QUESTIONS,
  MAX_SKILLS,
  REJECTIONS,
  RESOURCE_KINDS,
  SCANNING,
  VERSION_STATES,
  type TrackContent,
} from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { AuthoringService } from './authoring.service.ts';
import { LearningService } from './learning.service.ts';

const id = z.uuid();
const byId = z.strictObject({ id });
const inTrack = z.strictObject({ id, partId: id });
const status = z.enum(['draft', 'published', 'retired']);

const isUnique = (parts: { id: string }[]) =>
  new Set(parts.map((part) => part.id)).size === parts.length;
const TWICE = 'The same one is here twice';

const file = z.strictObject({
  id,
  title: z.string(),
  kind: z.enum(RESOURCE_KINDS),
  fileType: z.enum(FILE_TYPES),
  size: z.int(),
  state: z.enum(VERSION_STATES),
  rejectedReason: z.enum(REJECTIONS).nullable(),
});
export type TrackFile = z.infer<typeof file>;

const trackCard = z.strictObject({
  id,
  title: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  mandatory: z.boolean(),
  lessons: z.int(),
  done: z.int(),
});
const tracks = z.strictObject({ tracks: z.array(trackCard) });
export type Tracks = z.infer<typeof tracks>;

/** What somebody chose last. The right answer is only told to those who found it. */
const answer = z.strictObject({
  chosen: z.int(),
  correct: z.boolean(),
  explanation: z.string(),
});
export type Answer = z.infer<typeof answer>;
const track = z.strictObject({
  id,
  title: z.string(),
  mandatory: z.boolean(),
  lessons: z.array(
    z.strictObject({
      id,
      title: z.string(),
      minutes: z.int().nullable(),
      body: z.string(),
      done: z.boolean(),
      files: z.array(file),
      questions: z.array(
        z.strictObject({
          id,
          question: z.string(),
          options: z.array(z.string()),
          answer: answer.nullable(),
        }),
      ),
    }),
  ),
});
export type Track = z.infer<typeof track>;

const choice = z.strictObject({
  chosen: z
    .int()
    .min(0)
    .max(MAX_OPTIONS - 1),
});
const completion = z.strictObject({
  tracks: z.array(z.strictObject({ id, title: z.string() })),
  people: z.array(z.strictObject({ id, fullName: z.string(), done: z.array(id) })),
});
export type Completion = z.infer<typeof completion>;

/** Unfinished work can be saved. Only publishing needs everything filled in. */
const content = z.strictObject({
  title: z.string().trim().max(120),
  summary: z.string().trim().max(200),
  skills: z.array(z.string().trim().min(1).max(40)).max(MAX_SKILLS),
  mandatory: z.boolean(),
  lessons: z
    .array(
      z.strictObject({
        id,
        title: z.string().trim().max(120),
        minutes: z.int().min(1).max(600).nullable(),
        body: z.string().max(10_000),
        files: z.array(id).max(MAX_LESSON_FILES),
        questions: z
          .array(
            z.strictObject({
              id,
              question: z.string().trim().max(300),
              options: z.array(z.string().trim().max(200)).min(2).max(MAX_OPTIONS),
              correct: z.int().min(0),
              explanation: z.string().trim().max(500),
            }),
          )
          .max(MAX_QUESTIONS),
      }),
    )
    .max(MAX_LESSONS)
    .refine(isUnique, TWICE)
    .refine((lessons) => isUnique(lessons.flatMap(({ questions }) => questions)), TWICE),
}) satisfies z.ZodType<TrackContent>;

const authoring = z.strictObject({
  tracks: z.array(
    z.strictObject({
      id,
      title: z.string(),
      /** Newest first. */
      versions: z.array(
        z.strictObject({
          id,
          versionNo: z.int(),
          status,
          lessons: z.int(),
          publishedAt: z.iso.datetime().nullable(),
        }),
      ),
    }),
  ),
});
export type AuthoredTracks = z.infer<typeof authoring>;
const version = z.strictObject({
  id,
  trackId: id,
  versionNo: z.int(),
  status,
  revision: z.int(),
  content,
  uploadsOpen: z.boolean(),
  scanning: z.enum(SCANNING),
  maxMegabytes: z.int(),
  /** Every file of the track, also those that no lesson uses. */
  files: z.array(file),
});
export type TrackVersion = z.infer<typeof version>;
const change = z.strictObject({ revision: z.int().min(0), content });
const revised = z.strictObject({ revision: z.int() });
/** The file itself: it is made for this person, and nothing of it is kept. */
const certificate = z.strictObject({ pdf: z.base64() });
const publication = z.strictObject({ revision: z.int().min(0) });

/** Staff only. To anybody else, nothing of it exists (FR-SLS-001). */
@Controller()
export class LearningController {
  readonly #learning: LearningService;
  readonly #authoring: AuthoringService;

  constructor(
    @Inject(LearningService) learning: LearningService,
    @Inject(AuthoringService) authoringService: AuthoringService,
  ) {
    this.#learning = learning;
    this.#authoring = authoringService;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/learning/tracks',
    summary: 'The tracks for staff, and how far you are',
    access: 'learning.use',
    hidden: true,
    response: tracks,
  })
  async list(@Req() request: Request): Promise<Tracks> {
    return this.#learning.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/learning/tracks/:id',
    summary: 'The lessons of a track, with your own answers',
    access: 'learning.use',
    hidden: true,
    params: byId,
    response: track,
  })
  async read(@Req() request: Request): Promise<Track> {
    return this.#learning.read(callerOf(request).identity, inputOf(request, 'params', byId).id);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/learning/tracks/:id/certificate',
    summary: 'Your certificate for lessons that you finished. Nobody else can get it',
    access: 'learning.use',
    hidden: true,
    params: byId,
    response: certificate,
    rateLimits: [{ by: 'account', limit: 30, windowSeconds: 3600 }],
    errors: ['PREREQUISITE_UNMET'],
  })
  async certificate(@Req() request: Request): Promise<{ pdf: string }> {
    const { id } = inputOf(request, 'params', byId);
    const pdf = await this.#learning.certificate(callerOf(request).identity, id);
    return { pdf: pdf.toString('base64') };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/learning/tracks/:id/lessons/:partId/complete',
    summary: 'Mark a lesson complete',
    access: 'learning.use',
    hidden: true,
    params: inTrack,
  })
  async complete(@Req() request: Request): Promise<void> {
    const { id: trackId, partId } = inputOf(request, 'params', inTrack);
    await this.#learning.complete(callerOf(request).identity, trackId, partId);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/learning/tracks/:id/questions/:partId/attempt',
    summary: 'Answer a question. Nobody else sees what you chose',
    access: 'learning.use',
    hidden: true,
    params: inTrack,
    body: choice,
    response: answer,
  })
  async attempt(@Req() request: Request): Promise<Answer> {
    const { id: trackId, partId } = inputOf(request, 'params', inTrack);
    const { chosen } = inputOf(request, 'body', choice);
    return this.#learning.attempt(callerOf(request).identity, trackId, partId, chosen);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/learning/completion',
    summary: 'Who has finished the mandatory tracks. Nothing about optional ones, or answers',
    access: 'learning.author',
    hidden: true,
    response: completion,
  })
  async completion(@Req() request: Request): Promise<Completion> {
    return this.#learning.completion(callerOf(request).identity, request.ip);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/learning/authoring',
    summary: 'Every track that you may change, with its versions',
    access: 'learning.author',
    hidden: true,
    response: authoring,
  })
  async authored(@Req() request: Request): Promise<AuthoredTracks> {
    return this.#authoring.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/learning/tracks',
    summary: 'Start a new track. The answer is the ID of its draft',
    access: 'learning.author',
    hidden: true,
    response: byId,
    status: 201,
  })
  async start(@Req() request: Request): Promise<z.infer<typeof byId>> {
    return { id: await this.#authoring.start(callerOf(request).identity, request.ip) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/learning/tracks/:id/draft',
    summary: 'The draft of the next version, which starts as a copy',
    access: 'learning.author',
    hidden: true,
    params: byId,
    response: byId,
  })
  async draft(@Req() request: Request): Promise<z.infer<typeof byId>> {
    const { id: trackId } = inputOf(request, 'params', byId);
    return { id: await this.#authoring.draft(callerOf(request).identity, trackId, request.ip) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/learning/tracks/:id/retire',
    summary: 'Take a track away from staff. What they finished is kept',
    access: 'learning.author',
    hidden: true,
    params: byId,
  })
  async retire(@Req() request: Request): Promise<void> {
    const { id: trackId } = inputOf(request, 'params', byId);
    await this.#authoring.retire(callerOf(request).identity, trackId, request.ip);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/learning/versions/:id',
    summary: 'One version of a track, as its author sees it',
    access: 'learning.author',
    hidden: true,
    params: byId,
    response: version,
  })
  async version(@Req() request: Request): Promise<TrackVersion> {
    return this.#authoring.read(callerOf(request).identity, inputOf(request, 'params', byId).id);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/learning/versions/:id',
    summary: 'Save a draft as a whole',
    access: 'learning.author',
    hidden: true,
    params: byId,
    body: change,
    response: revised,
    errors: ['CONFLICT_REVISION'],
  })
  async save(@Req() request: Request): Promise<z.infer<typeof revised>> {
    const { id: versionId } = inputOf(request, 'params', byId);
    const { revision, content: written } = inputOf(request, 'body', change);
    const { identity } = callerOf(request);
    return { revision: await this.#authoring.save(identity, versionId, revision, written) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/learning/versions/:id/publish',
    summary: 'Show a draft to staff, in place of the version before it',
    access: 'learning.author',
    hidden: true,
    params: byId,
    body: publication,
    errors: ['CONFLICT_REVISION'],
  })
  async publish(@Req() request: Request): Promise<void> {
    const { id: versionId } = inputOf(request, 'params', byId);
    const { revision } = inputOf(request, 'body', publication);
    await this.#authoring.publish(callerOf(request).identity, versionId, revision, request.ip);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/learning/versions/:id',
    summary: 'Throw a draft away',
    access: 'learning.author',
    hidden: true,
    params: byId,
    errors: ['CONFLICT_REVISION'],
  })
  async discard(@Req() request: Request): Promise<void> {
    const { id: versionId } = inputOf(request, 'params', byId);
    await this.#authoring.discard(callerOf(request).identity, versionId, request.ip);
  }
}
