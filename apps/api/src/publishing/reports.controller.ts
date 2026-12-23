import { Controller, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { ImpactService } from './impact.service.ts';
import { ReportsService } from './reports.service.ts';

const byId = z.strictObject({ id: z.uuid() });
const byFunder = z.strictObject({ id: z.uuid(), funderId: z.uuid() });
const count = z.int().min(0);
const isoTime = z.iso.datetime();
const person = z.strictObject({ id: z.uuid(), fullName: z.string() });

const wanted = z
  .strictObject({
    title: z.string().trim().min(1, 'Give the report a name').max(200),
    /** Null for all cohorts together. Course leads name one of their own. */
    cohortId: z.uuid().nullable(),
    startsOn: z.iso.date('Choose a first day'),
    endsOn: z.iso.date('Choose a last day'),
  })
  .refine(({ startsOn, endsOn }) => startsOn <= endsOn, {
    path: ['endsOn'],
    error: 'This is before the first day',
  });
const report = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  cohort: z.string().nullable(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  createdAt: isoTime,
});
const list = z.strictObject({
  reports: z.array(z.strictObject({ ...report.shape, releasedTo: z.array(person) })),
  /** Who a report can be released to. For administrators only, and empty for others. */
  funders: z.array(person),
});
const released = z.strictObject({ reports: z.array(report) });
const files = z.strictObject({ pdf: z.url(), csv: z.url() });
const release = z.strictObject({ funderId: z.uuid() });

const impact = z.strictObject({
  /** The first day of the earliest cohort. Null before there is one. */
  since: z.iso.date().nullable(),
  trainees: count,
  /** Trainees who finished at least one course. */
  finished: count,
  outcomesVerified: count,
  papersPublished: count,
  /** Papers that RCIL used in a research brief or a community initiative (FR-ANL-007). */
  papersUsed: count,
  cohorts: z.array(z.strictObject({ name: z.string(), trainees: count, finished: count })),
  /** Only what its author agreed to show to everyone who sees their portfolio. */
  papers: z.array(
    z.strictObject({
      title: z.string(),
      author: z.string(),
      course: z.strictObject({ code: z.string(), title: z.string() }),
      publishedAt: isoTime,
      path: z.string(),
    }),
  ),
  portfolios: z.array(z.strictObject({ name: z.string(), path: z.string() })),
});

export type WantedReport = z.infer<typeof wanted>;
export type ReportList = z.infer<typeof list>;
export type ReleasedReports = z.infer<typeof released>;
export type ReportFiles = z.infer<typeof files>;
export type Impact = z.infer<typeof impact>;

@Controller()
export class ReportsController {
  readonly #reports: ReportsService;
  readonly #impact: ImpactService;

  constructor(
    @Inject(ReportsService) reports: ReportsService,
    @Inject(ImpactService) impactService: ImpactService,
  ) {
    this.#reports = reports;
    this.#impact = impactService;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/impact',
    summary: 'Totals of the whole programme, and the work that its authors chose to show',
    access: 'impact.read',
    response: impact,
  })
  async impact(): Promise<Impact> {
    return this.#impact.read();
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/reports',
    summary: 'Reports of the cohorts you lead, or all of them for an administrator',
    access: 'report.generate',
    response: list,
  })
  async list(@Req() request: Request): Promise<ReportList> {
    return this.#reports.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/reports',
    summary: 'Make a report as PDF and CSV. It holds totals only',
    access: 'report.generate',
    body: wanted,
    response: byId,
    status: 201,
    rateLimits: [{ by: 'account', limit: 30, windowSeconds: 3600 }],
    errors: ['NOT_FOUND', 'FEATURE_DISABLED'],
  })
  async make(@Req() request: Request): Promise<{ id: string }> {
    const id = await this.#reports.make(
      callerOf(request).identity,
      inputOf(request, 'body', wanted),
      request.ip,
    );
    return { id };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/reports/released',
    summary: 'Reports that were released to you',
    access: 'report.download',
    response: released,
  })
  async released(@Req() request: Request): Promise<ReleasedReports> {
    return this.#reports.released(callerOf(request).identity);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/reports/:id',
    summary: 'Links to the two files of a report. They work for five minutes',
    access: 'report.download',
    params: byId,
    response: files,
    errors: ['NOT_FOUND', 'FEATURE_DISABLED'],
  })
  async files(@Req() request: Request): Promise<ReportFiles> {
    const { id } = inputOf(request, 'params', byId);
    return this.#reports.files(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/reports/:id/releases',
    summary: 'Release a report to a funder',
    access: 'report.release',
    params: byId,
    body: release,
    errors: ['NOT_FOUND'],
  })
  async release(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { funderId } = inputOf(request, 'body', release);
    await this.#reports.release(callerOf(request).identity, id, funderId, request.ip);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/reports/:id/releases/:funderId',
    summary: 'Withdraw a report from a funder',
    access: 'report.release',
    params: byFunder,
    errors: ['NOT_FOUND'],
  })
  async withdraw(@Req() request: Request): Promise<void> {
    const { id, funderId } = inputOf(request, 'params', byFunder);
    await this.#reports.withdraw(callerOf(request).identity, id, funderId, request.ip);
  }
}
