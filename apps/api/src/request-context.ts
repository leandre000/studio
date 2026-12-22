import { randomUUID } from 'node:crypto';
import type { Role } from '@studio/shared';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';

export interface Identity {
  userId: string;
  roles: Role[];
}

export interface RequestContext {
  traceId: string;
  identity: Identity | null;
  /** Route pattern, such as `/api/v1/users/:id`. Never the real URL, which can hold tokens. */
  route: string | null;
}

const contexts = new WeakMap<Request, RequestContext>();

export function contextOf(request: Request): RequestContext {
  const context = contexts.get(request);
  if (!context) throw new Error('The request context middleware did not run');
  return context;
}

/** Gives each request a trace ID and writes one log line when it ends (TDB 5.8). */
export function requestContext(logger: Logger) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const context: RequestContext = { traceId: randomUUID(), identity: null, route: null };
    contexts.set(request, context);
    response.setHeader('X-Trace-Id', context.traceId);

    const startedAt = performance.now();
    response.once('close', () => {
      logger.info(
        {
          traceId: context.traceId,
          userId: context.identity?.userId,
          method: request.method,
          route: context.route ?? 'unmatched',
          status: response.statusCode,
          durationMs: Math.round(performance.now() - startedAt),
          ...(!response.writableFinished && { aborted: true }),
        },
        'request',
      );
    });
    next();
  };
}
