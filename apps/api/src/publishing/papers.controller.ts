import { Controller, Inject, Req } from '@nestjs/common';
import { ADOPTION_KINDS, COURSE_CODES, PAPER_STATUSES, PAPER_VISIBILITIES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { PapersService } from './papers.service.ts';
import { PortfolioService } from './portfolio.service.ts';

const byId = z.strictObject({ id: z.uuid() });
const byArtifact = z.strictObject({ artifactId: z.uuid() });
const link = z.strictObject({ url: z.url() });
const path = z.strictObject({ path: z.string() });
const count = z.int().min(0);
const outcome = z.strictObject({ code: z.string(), title: z.string() });
const course = z.strictObject({ code: z.string(), title: z.string() });
const isoTime = z.iso.datetime();

const adoption = z.strictObject({
  kind: z.enum(ADOPTION_KINDS),
  /** The name of the brief or the initiative. */
  title: z.string().trim().min(1, 'Say which one').max(200),
  adoptedOn: z.iso.date('Choose a day'),
});
const recorded = adoption.extend({ id: z.uuid() });
const oneAdoption = byId.extend({ adoptionId: z.uuid() });

const choice = z.strictObject({
  enrollmentId: z.uuid(),
  title: z.string().trim().min(1, 'Give your paper a title').max(200),
  sections: z.array(z.uuid()).min(1, 'Choose at least one section').max(200),
  evidence: z.array(z.uuid()).max(200),
});
/** Exactly what readers get. */
export const paperView = z.strictObject({
  title: z.string(),
  author: z.string(),
  course,
  publishedAt: isoTime.nullable(),
  parts: z.array(
    z.strictObject({
      title: z.string(),
      sections: z.array(z.strictObject({ title: z.string(), html: z.string() })),
    }),
  ),
  references: z.array(
    z.strictObject({
      before: z.string(),
      title: z.string(),
      after: z.string(),
      url: z.string().nullable(),
    }),
  ),
  evidence: z.array(
    z.strictObject({
      title: z.string(),
      outcomes: z.array(outcome),
      verifiedBy: z.string().nullable(),
      verifiedAt: isoTime.nullable(),
      pictureUrl: z.url().nullable(),
    }),
  ),
});

const portfolio = z.strictObject({
  /** The page that others open. Null while there is no link. */
  path: z.string().nullable(),
  courses: z.array(
    z.strictObject({
      enrollmentId: z.uuid(),
      code: z.enum(COURSE_CODES),
      title: z.string(),
      required: count,
      verified: count,
      /** Every required outcome is verified, so the work can become a paper (FR-PUB-001). */
      isReady: z.boolean(),
      sections: z.array(
        z.strictObject({ id: z.uuid(), module: z.string(), title: z.string(), words: count }),
      ),
      evidence: z.array(
        z.strictObject({
          id: z.uuid(),
          title: z.string(),
          outcomes: z.array(outcome),
          pictureUrl: z.url().nullable(),
          /** The student agreed to show it on the portfolio page. */
          isShown: z.boolean(),
        }),
      ),
    }),
  ),
  papers: z.array(
    z.strictObject({
      id: z.uuid(),
      enrollmentId: z.uuid(),
      title: z.string(),
      status: z.enum(PAPER_STATUSES),
      changeRequest: z.string().nullable(),
      approvedBy: z.string().nullable(),
      visibility: z.enum(PAPER_VISIBILITIES),
      keepAnonymisedCopy: z.boolean(),
      path: z.string().nullable(),
      sentAt: isoTime,
      publishedAt: isoTime.nullable(),
      /** Where RCIL used it (FR-ANL-007). */
      adoptions: z.array(recorded),
    }),
  ),
});

const forStaff = z.strictObject({
  papers: z.array(
    z.strictObject({
      id: z.uuid(),
      title: z.string(),
      author: z.string(),
      course,
      cohort: z.string().nullable(),
      status: z.enum(PAPER_STATUSES),
      visibility: z.enum(PAPER_VISIBILITIES),
      sentAt: isoTime,
      adoptions: z.array(recorded),
    }),
  ),
});
const returned = z.strictObject({
  message: z.string().trim().min(1, 'Say what has to change').max(2000),
});
const publishing = z.strictObject({
  visibility: z.enum(PAPER_VISIBILITIES),
  /** The answer is no unless the student chose yes (FR-PUB-009). */
  keepAnonymisedCopy: z.boolean(),
});

export type MyPortfolio = z.infer<typeof portfolio>;
export type StaffPapers = z.infer<typeof forStaff>;
export type Adoption = z.infer<typeof adoption>;
export type Publishing = z.infer<typeof publishing>;

@Controller()
export class PapersController {
  readonly #papers: PapersService;
  readonly #portfolio: PortfolioService;

  constructor(
    @Inject(PapersService) papers: PapersService,
    @Inject(PortfolioService) portfolioService: PortfolioService,
  ) {
    this.#papers = papers;
    this.#portfolio = portfolioService;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/me/portfolio',
    summary: 'Your papers, what can become one, and what your portfolio page shows',
    access: 'portfolio.show_artifact',
    response: portfolio,
  })
  async mine(@Req() request: Request): Promise<MyPortfolio> {
    return this.#portfolio.mine(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/me/portfolio/link',
    summary: 'Make a link to your portfolio page. An earlier one stops working',
    access: 'portfolio.show_artifact',
    response: path,
    rateLimits: [{ by: 'account', limit: 30, windowSeconds: 3600 }],
  })
  async share(@Req() request: Request): Promise<{ path: string }> {
    return { path: await this.#portfolio.share(callerOf(request).identity, request.ip) };
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/me/portfolio/link',
    summary: 'Close your portfolio page. Its link stops working at once',
    access: 'portfolio.show_artifact',
  })
  async close(@Req() request: Request): Promise<void> {
    await this.#portfolio.close(callerOf(request).identity, request.ip);
  }

  @Endpoint({
    method: 'PUT',
    path: '/api/v1/me/portfolio/items/:artifactId',
    summary: 'Agree to show verified evidence on your portfolio page',
    access: 'portfolio.show_artifact',
    params: byArtifact,
    errors: ['NOT_FOUND', 'PREREQUISITE_UNMET'],
  })
  async show(@Req() request: Request): Promise<void> {
    const { artifactId } = inputOf(request, 'params', byArtifact);
    await this.#portfolio.show(callerOf(request).identity, artifactId);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/me/portfolio/items/:artifactId',
    summary: 'Stop showing evidence on your portfolio page',
    access: 'portfolio.show_artifact',
    params: byArtifact,
  })
  async hide(@Req() request: Request): Promise<void> {
    const { artifactId } = inputOf(request, 'params', byArtifact);
    await this.#portfolio.hide(callerOf(request).identity, artifactId);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/publications/preview',
    summary: 'See your paper before you send it in. Nothing is kept',
    access: 'portfolio.show_artifact',
    body: choice,
    response: paperView,
    errors: ['NOT_FOUND', 'PREREQUISITE_UNMET', 'CONFLICT_REVISION'],
  })
  async preview(@Req() request: Request): Promise<z.infer<typeof paperView>> {
    return this.#papers.preview(callerOf(request).identity, inputOf(request, 'body', choice));
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/publications',
    summary: 'Make a paper from verified work, and ask for approval',
    access: 'portfolio.show_artifact',
    body: choice,
    response: byId,
    status: 201,
    rateLimits: [{ by: 'account', limit: 20, windowSeconds: 3600 }],
    errors: ['NOT_FOUND', 'PREREQUISITE_UNMET', 'CONFLICT_REVISION'],
  })
  async promote(@Req() request: Request): Promise<{ id: string }> {
    const id = await this.#papers.promote(
      callerOf(request).identity,
      inputOf(request, 'body', choice),
      request.ip,
    );
    return { id };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/publications',
    summary: 'Papers of the cohorts you lead: those that wait for approval, and the rest',
    access: 'publication.approve',
    response: forStaff,
  })
  async list(@Req() request: Request): Promise<StaffPapers> {
    return this.#papers.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/publications/:id',
    summary: 'Read a paper of your own, or of a cohort you lead',
    access: 'signed-in',
    params: byId,
    response: paperView,
    errors: ['NOT_FOUND'],
  })
  async read(@Req() request: Request): Promise<z.infer<typeof paperView>> {
    return this.#papers.read(callerOf(request).identity, inputOf(request, 'params', byId).id);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/publications/:id/pdf',
    summary: 'A link to the PDF of the same paper',
    access: 'signed-in',
    params: byId,
    response: link,
    errors: ['NOT_FOUND', 'FEATURE_DISABLED'],
  })
  async pdf(@Req() request: Request): Promise<{ url: string }> {
    const { id } = inputOf(request, 'params', byId);
    return { url: await this.#papers.pdf(callerOf(request).identity, id) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/publications/:id/approve',
    summary: 'Approve a paper. The author still chooses who can read it',
    access: 'publication.approve',
    params: byId,
    errors: ['NOT_FOUND', 'CONFLICT_REVISION', 'FORBIDDEN'],
  })
  async approve(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#papers.approve(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/publications/:id/return',
    summary: 'Ask the author for a change',
    access: 'publication.approve',
    params: byId,
    body: returned,
    errors: ['NOT_FOUND', 'CONFLICT_REVISION', 'FORBIDDEN'],
  })
  async return(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    const { message } = inputOf(request, 'body', returned);
    await this.#papers.return(callerOf(request).identity, id, message, request.ip);
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/publications/:id/visibility',
    summary: 'Choose who can read your approved paper, and agree to that',
    access: 'portfolio.show_artifact',
    params: byId,
    body: publishing,
    response: z.strictObject({ path: z.string().nullable() }),
    errors: ['NOT_FOUND', 'PREREQUISITE_UNMET'],
  })
  async publish(@Req() request: Request): Promise<{ path: string | null }> {
    const { id } = inputOf(request, 'params', byId);
    const wanted = inputOf(request, 'body', publishing);
    return {
      path: await this.#papers.publish(callerOf(request).identity, id, wanted, request.ip),
    };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/publications/:id/revoke',
    summary: 'Take a paper back. Its link stops working at once',
    access: 'signed-in',
    params: byId,
    errors: ['NOT_FOUND', 'FORBIDDEN'],
  })
  async revoke(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', byId);
    await this.#papers.revoke(callerOf(request).identity, id, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/publications/:id/adoptions',
    summary: 'Record that RCIL used this paper in a research brief or a community initiative',
    access: 'publication.approve',
    params: byId,
    body: adoption,
    response: byId,
    status: 201,
    errors: ['NOT_FOUND', 'PREREQUISITE_UNMET', 'FORBIDDEN'],
  })
  async adopt(@Req() request: Request): Promise<{ id: string }> {
    const { id } = inputOf(request, 'params', byId);
    const body = inputOf(request, 'body', adoption);
    return { id: await this.#papers.adopt(callerOf(request).identity, id, body, request.ip) };
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/publications/:id/adoptions/:adoptionId',
    summary: 'Take back a record that was wrong',
    access: 'publication.approve',
    params: oneAdoption,
    errors: ['NOT_FOUND'],
  })
  async unadopt(@Req() request: Request): Promise<void> {
    const { id, adoptionId } = inputOf(request, 'params', oneAdoption);
    await this.#papers.unadopt(callerOf(request).identity, id, adoptionId, request.ip);
  }
}
