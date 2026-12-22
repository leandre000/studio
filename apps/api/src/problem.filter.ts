import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Logger } from 'pino';
import { Problem } from './problem.ts';
import { contextOf } from './request-context.ts';

/** Turns errors raised by Nest or Express into ours. Undefined means unexpected. */
function toProblem(error: unknown): Problem | undefined {
  if (error instanceof Problem) return error;
  const status =
    error instanceof HttpException
      ? error.getStatus()
      : // The body parser's errors carry a status: bad JSON is 400, too large is 413.
        error instanceof Error && 'expose' in error && 'status' in error && error.expose === true
        ? error.status
        : undefined;
  if (status === 404) return new Problem('NOT_FOUND');
  if (status === 413) return new Problem('VALIDATION_FAILED', { detail: 'That is too large' });
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new Problem('VALIDATION_FAILED', { detail: 'The request could not be read' });
  }
  return undefined;
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  readonly #logger: Logger;

  constructor(logger: Logger) {
    this.#logger = logger;
  }

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const { traceId } = contextOf(http.getRequest<Request>());

    let problem = toProblem(error);
    if (!problem) {
      this.#logger.error({ traceId, err: error }, 'unexpected error');
      problem = new Problem('INTERNAL');
    }
    if (response.headersSent) {
      response.destroy();
      return;
    }
    if (problem.retryAfterSeconds) response.setHeader('Retry-After', problem.retryAfterSeconds);
    response.status(problem.status).type('application/problem+json').send(problem.toJSON(traceId));
  }
}
