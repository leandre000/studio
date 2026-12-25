import { randomUUID } from 'node:crypto';
import type { Role } from '@studio/shared';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';

export interface Identity {
  userId: string;
  roles: Role[];
}

/** Someone signed in, and the session they are using. */
export interface Caller {
  identity: Identity;
  session: { id: string; csrfToken: string };
  /**
   * `verify` or `set_up` while a second step is still needed. Until it is `done`, the
   * person can do almost nothing. People who do not use two-step sign-in are `done`.
   */
  mfa: 'done' | 'verify' | 'set_up';
}

export interface RequestContext {
  traceId: string;
  caller: Caller | null;
  /** Route pattern, such as `/api/v1/users/:id`. Never the real URL, which can hold tokens. */
  route: string | null;
  /** What the browser said about where a change came from, if it was refused for that. */
  refusedFrom?: { origin: string; site: string };
}

const contexts = new WeakMap<Request, RequestContext>();

export function contextOf(request: Request): RequestContext {
  const context = contexts.get(request);
  if (!context) throw new Error('The request context middleware did not run');
  return context;
}

/** Who is asking. The guard has already refused anyone else, unless the endpoint is public. */
export function callerOf(request: Request): Caller;
export function callerOf(request: Request, needed: 'optional'): Caller | null;
export function callerOf(request: Request, needed?: 'optional'): Caller | null {
  const { caller } = contextOf(request);
  if (!caller && needed !== 'optional') throw new Error('This endpoint must not be public');
  return caller;
}

/** Gives each request a trace ID and writes one log line when it ends (TDB 5.8). */
export function requestContext(logger: Logger) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const context: RequestContext = { traceId: randomUUID(), caller: null, route: null };
    contexts.set(request, context);
    response.setHeader('X-Trace-Id', context.traceId);

    const startedAt = performance.now();
    response.once('close', () => {
      logger.info(
        {
          traceId: context.traceId,
          userId: context.caller?.identity.userId,
          method: request.method,
          route: context.route ?? 'unmatched',
          status: response.statusCode,
          durationMs: Math.round(performance.now() - startedAt),
          ...(context.refusedFrom && { refusedFrom: context.refusedFrom }),
          ...(!response.writableFinished && { aborted: true }),
        },
        'request',
      );
    });
    next();
  };
}
