import { Controller, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { paperView } from './papers.controller.ts';
import { PublicService } from './public.service.ts';

const secret = z.string().max(100);
const byToken = z.strictObject({ token: secret });
const byLink = z.strictObject({ slug: secret, token: secret });
const link = z.strictObject({ url: z.url() });
/** Only what is listed here can leave (FR-PUB-005). */
const portfolioPage = z.strictObject({
  name: z.string(),
  papers: z.array(
    z.strictObject({
      title: z.string(),
      course: paperView.shape.course,
      publishedAt: z.iso.datetime(),
      path: z.string(),
    }),
  ),
  evidence: paperView.shape.evidence,
});

export type PortfolioPage = z.infer<typeof portfolioPage>;

/** Pages for anybody who has the link. A wrong or old link says "not found", and nothing more. */
@Controller()
export class PublicController {
  readonly #public: PublicService;

  constructor(@Inject(PublicService) service: PublicService) {
    this.#public = service;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/public/papers/:token',
    summary: 'Read a published paper',
    access: 'public',
    params: byToken,
    response: paperView,
    errors: ['NOT_FOUND'],
  })
  async paper(@Req() request: Request): Promise<z.infer<typeof paperView>> {
    return this.#public.paper(inputOf(request, 'params', byToken).token);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/public/papers/:token/pdf',
    summary: 'A link to the PDF of a published paper',
    access: 'public',
    params: byToken,
    response: link,
    errors: ['NOT_FOUND', 'FEATURE_DISABLED'],
  })
  async pdf(@Req() request: Request): Promise<{ url: string }> {
    return { url: await this.#public.pdf(inputOf(request, 'params', byToken).token) };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/public/portfolios/:slug/:token',
    summary: 'The portfolio page of a student: published papers, and evidence they agreed to show',
    access: 'public',
    params: byLink,
    response: portfolioPage,
    errors: ['NOT_FOUND'],
  })
  async portfolio(@Req() request: Request): Promise<PortfolioPage> {
    const { slug, token } = inputOf(request, 'params', byLink);
    return this.#public.portfolio(slug, token);
  }
}
