import { Controller, Inject, Req } from '@nestjs/common';
import {
  ARTIFACT_STATUSES,
  COURSE_CODES,
  COVERAGE_STATES,
  FILE_TYPES,
  MAX_EVIDENCE_BYTES,
  REJECTIONS,
  VERSION_STATES,
} from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { EvidenceService } from './evidence.service.ts';

const artifactId = z.strictObject({ id: z.uuid() });
const file = z.strictObject({
  name: z.string().trim().min(1).max(200),
  size: z.int().positive('This file is empty').max(MAX_EVIDENCE_BYTES, 'Files can be up to 25 MB'),
});
const about = z.strictObject({
  title: z.string().trim().min(1, 'Give it a title').max(200),
  description: z.string().trim().max(2_000),
  /** The day it was collected. */
  capturedOn: z.iso.date().nullable(),
  outcomeIds: z.array(z.uuid()).min(1, 'Choose what this is evidence for').max(20),
});
const newArtifact = about.extend({ file, keepLocation: z.boolean() });
const newVersion = z.strictObject({ file });
const upload = z.strictObject({
  id: z.uuid(),
  versionNo: z.int(),
  /** Send the file here with PUT, within five minutes. */
  url: z.url(),
  expiresAt: z.iso.datetime(),
});

const preview = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('table'),
    header: z.array(z.string()),
    rows: z.array(z.array(z.string())),
    rowCount: z.int(),
    columnCount: z.int(),
  }),
  z.strictObject({ kind: z.literal('text'), start: z.string() }),
  z.strictObject({ kind: z.literal('picture'), width: z.int(), height: z.int() }),
]);
const version = z.strictObject({
  versionNo: z.int(),
  fileName: z.string(),
  fileType: z.enum(FILE_TYPES),
  size: z.int(),
  state: z.enum(VERSION_STATES),
  rejectedReason: z.enum(REJECTIONS).nullable(),
  createdAt: z.iso.datetime(),
});
const outcome = z.strictObject({ id: z.uuid(), code: z.string(), title: z.string() });
const artifact = z.strictObject({
  id: z.uuid(),
  courseCode: z.enum(COURSE_CODES),
  title: z.string(),
  description: z.string(),
  capturedOn: z.iso.date().nullable(),
  keepLocation: z.boolean(),
  hasLocation: z.boolean(),
  status: z.enum(ARTIFACT_STATUSES),
  verifiedVersion: z.int().nullable(),
  /** The version that counts now. */
  current: version,
  /** A newer version that is on its way, or was refused. */
  next: version.nullable(),
  preview: preview.nullable(),
  /** A small copy of a picture. The link works for five minutes. */
  pictureUrl: z.url().nullable(),
  outcomes: z.array(outcome),
  /** Classmates can read it and say what they think, while it is a draft. */
  isOpenToClassmates: z.boolean(),
  updatedAt: z.iso.datetime(),
});
const list = z.strictObject({
  /** Off while there is nowhere to put files, or nothing to scan them with. */
  uploadsOpen: z.boolean(),
  /** True where files are not scanned, so only made-up ones may be used. */
  testDataOnly: z.boolean(),
  artifacts: z.array(artifact),
});
export const artifactDetail = artifact.extend({ mine: z.boolean(), versions: z.array(version) });

const coverageQuery = z.strictObject({ course: z.enum(COURSE_CODES) });
const coverage = z.strictObject({
  outcomes: z.array(
    outcome.extend({
      moduleTitle: z.string(),
      required: z.boolean(),
      state: z.enum(COVERAGE_STATES),
      evidenceCount: z.int(),
    }),
  ),
});
const linkQuery = z.strictObject({ version: z.coerce.number().int().positive().optional() });
const link = z.strictObject({ url: z.url() });

export type NewArtifact = z.infer<typeof newArtifact>;
export type AboutArtifact = z.infer<typeof about>;
export type NewFile = z.infer<typeof file>;
export type Upload = z.infer<typeof upload>;
export type ArtifactVersion = z.infer<typeof version>;
export type Artifact = z.infer<typeof artifact>;
export type ArtifactDetail = z.infer<typeof artifactDetail>;
export type EvidenceList = z.infer<typeof list>;
export type Coverage = z.infer<typeof coverage>;

const UPLOAD_LIMIT = [{ by: 'account', limit: 60, windowSeconds: 3600 } as const];

@Controller()
export class EvidenceController {
  readonly #evidence: EvidenceService;

  constructor(@Inject(EvidenceService) evidence: EvidenceService) {
    this.#evidence = evidence;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/artifacts',
    summary: 'Your own evidence, the newest first',
    access: 'evidence.upload',
    response: list,
  })
  async list(@Req() request: Request): Promise<EvidenceList> {
    return this.#evidence.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/artifacts/upload-slot',
    summary: 'Describe new evidence, and get a link to send its file to',
    access: 'evidence.upload',
    body: newArtifact,
    response: upload,
    rateLimits: UPLOAD_LIMIT,
    errors: ['FILE_REJECTED', 'FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async start(@Req() request: Request): Promise<Upload> {
    return this.#evidence.start(callerOf(request).identity, inputOf(request, 'body', newArtifact));
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/artifacts/:id',
    summary: 'One piece of evidence and all its versions, for its owner and their staff',
    access: 'signed-in',
    params: artifactId,
    response: artifactDetail,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<ArtifactDetail> {
    const { id } = inputOf(request, 'params', artifactId);
    return this.#evidence.read(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/artifacts/:id',
    summary: 'Change what you wrote about your evidence',
    access: 'evidence.upload',
    params: artifactId,
    body: about,
    errors: ['NOT_FOUND', 'ALREADY_VERIFIED_LOCKED'],
  })
  async describe(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', artifactId);
    const body = inputOf(request, 'body', about);
    await this.#evidence.describe(callerOf(request).identity, id, body);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/artifacts/:id',
    summary: 'Replace the file. The versions before it are kept',
    access: 'evidence.upload',
    params: artifactId,
    body: newVersion,
    response: upload,
    rateLimits: UPLOAD_LIMIT,
    errors: ['FILE_REJECTED', 'FEATURE_DISABLED', 'NOT_FOUND'],
  })
  async replace(@Req() request: Request): Promise<Upload> {
    const { id } = inputOf(request, 'params', artifactId);
    const body = inputOf(request, 'body', newVersion);
    return this.#evidence.replace(callerOf(request).identity, id, body.file);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/artifacts/:id/confirm',
    summary: 'Say that the file has been sent, so that it can be checked',
    access: 'evidence.upload',
    params: artifactId,
    errors: ['NOT_FOUND'],
  })
  async confirm(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', artifactId);
    await this.#evidence.confirm(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/artifacts/:id',
    summary: 'Take your evidence off the board. Verified evidence stays',
    access: 'evidence.upload',
    params: artifactId,
    errors: ['NOT_FOUND', 'ALREADY_VERIFIED_LOCKED'],
  })
  async remove(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', artifactId);
    await this.#evidence.remove(callerOf(request).identity, id);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/artifacts/:id/download-url',
    summary: 'A link to the file that works for five minutes',
    access: 'signed-in',
    params: artifactId,
    query: linkQuery,
    response: link,
    errors: ['NOT_FOUND', 'FEATURE_DISABLED'],
  })
  async download(@Req() request: Request): Promise<z.infer<typeof link>> {
    const { id } = inputOf(request, 'params', artifactId);
    const query = inputOf(request, 'query', linkQuery);
    return {
      url: await this.#evidence.download(callerOf(request).identity, id, query.version),
    };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/outcomes/coverage',
    summary: 'Which outcomes of a course have evidence, and which are verified',
    access: 'evidence.upload',
    query: coverageQuery,
    response: coverage,
    errors: ['NOT_FOUND'],
  })
  async coverage(@Req() request: Request): Promise<Coverage> {
    const { course } = inputOf(request, 'query', coverageQuery);
    return this.#evidence.coverage(callerOf(request).identity, course);
  }
}
