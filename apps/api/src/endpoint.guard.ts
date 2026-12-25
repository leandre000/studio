import { timingSafeEqual } from 'node:crypto';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { can } from '@studio/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { ENDPOINT, type EndpointOptions } from './endpoint.ts';
import { Problem, type FieldError } from './problem.ts';
import type { RateLimits } from './rate-limits.ts';
import { contextOf, type Caller } from './request-context.ts';

export type CallerReader = (request: Request) => Promise<Caller | null>;

const validated = new WeakMap<Request, Record<Part, unknown>>();
const PARTS = ['params', 'query', 'body'] as const;
type Part = (typeof PARTS)[number];

/** Checks every request in a fixed order: who, how often, allowed or not, well formed or not. */
export class EndpointGuard implements CanActivate {
  readonly #readCaller: CallerReader;
  readonly #origins: ReadonlySet<string>;
  readonly #rateLimits: RateLimits;

  constructor(readCaller: CallerReader, rateLimits: RateLimits, origins: string[]) {
    this.#readCaller = readCaller;
    this.#origins = new Set(origins);
    this.#rateLimits = rateLimits;
  }

  async canActivate(execution: ExecutionContext): Promise<boolean> {
    const request = execution.switchToHttp().getRequest<Request>();
    const endpoint = Reflect.getMetadata(ENDPOINT, execution.getHandler()) as EndpointOptions;
    const context = contextOf(request);
    context.route = (request.route as { path: string }).path;
    const changes = endpoint.method !== 'GET';
    if (changes && !this.#isFromHere(request)) {
      context.refusedFrom = {
        origin: request.get('origin')?.slice(0, 200) ?? 'none',
        site: request.get('sec-fetch-site')?.slice(0, 20) ?? 'none',
      };
      throw new Problem('FORBIDDEN', {
        detail:
          'Your browser did not say that this came from the studio. Load the page again. If that does not help, use a private window or another browser.',
      });
    }
    const caller = await this.#readCaller(request);
    context.caller = caller;

    await this.#rateLimits.check(`${endpoint.method} ${context.route}`, endpoint.rateLimits ?? [], {
      userId: caller?.identity.userId,
      email: typedEmail(request.body),
      address: request.ip ?? 'unknown',
    });

    if (endpoint.access !== 'public') {
      if (!caller) throw new Problem('AUTH_REQUIRED');
      if (changes && !matchesCsrf(caller.session.csrfToken, request.get('x-csrf-token'))) {
        throw new Problem('FORBIDDEN');
      }
      if (caller.mfa !== 'done' && !endpoint.beforeMfa) throw new Problem('AUTH_MFA_REQUIRED');
      if (endpoint.access !== 'signed-in' && !can(caller.identity.roles, endpoint.access)) {
        throw new Problem(endpoint.hidden ? 'NOT_FOUND' : 'FORBIDDEN');
      }
    }

    validated.set(request, parse(request, endpoint));
    return true;
  }

  /**
   * Browsers say which site a change comes from, and pages cannot fake it. When something on the
   * way took the address out, the browser's other header for the same question decides.
   */
  #isFromHere(request: Request): boolean {
    const origin = request.get('origin') ?? 'null';
    if (origin !== 'null') return this.#origins.has(origin);
    return request.get('sec-fetch-site') === 'same-origin';
  }
}

function matchesCsrf(expected: string, given: string | undefined): boolean {
  const [a, b] = [Buffer.from(expected), Buffer.from(given ?? '')];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Read before the input is checked, so that wrong input counts too. */
function typedEmail(body: unknown): string | undefined {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? email.toLowerCase().slice(0, 254) : undefined;
}

/** Far more than any of our forms needs. Thousands would use up the room for calls. */
const DEEPEST = 32;

/**
 * PostgreSQL has no room in a text for the character with number zero. Text copied from a PDF
 * can hold one, and nobody sees it. So it goes, and the rest is kept.
 */
function withoutNul(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.replaceAll('\0', '');
  if (typeof value !== 'object' || value === null) return value;
  if (depth === DEEPEST) {
    throw new Problem('VALIDATION_FAILED', { detail: 'The request could not be read' });
  }
  if (Array.isArray(value)) return value.map((one) => withoutNul(one, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [key, withoutNul(one, depth + 1)]),
  );
}

function parse(request: Request, endpoint: EndpointOptions): Record<Part, unknown> {
  const errors: FieldError[] = [];
  const values: Record<Part, unknown> = { params: undefined, query: undefined, body: undefined };
  for (const part of PARTS) {
    const schema: z.ZodType | undefined = endpoint[part];
    const input = withoutNul(request[part]);
    if (!schema) {
      const isEmpty = input == null || Object.keys(input).length === 0;
      if (!isEmpty) errors.push({ field: part, message: 'Nothing is expected here' });
      continue;
    }
    const result = schema.safeParse(input);
    if (result.success) values[part] = result.data;
    else {
      for (const issue of result.error.issues) {
        errors.push({ field: [part, ...issue.path].join('.'), message: issue.message });
      }
    }
  }
  if (errors.length > 0) throw new Problem('VALIDATION_FAILED', { errors });
  return values;
}

/**
 * The checked input for this request. Pass the endpoint's own schema to get its type:
 * `inputOf(request, 'body', schema)`.
 */
export function inputOf<T extends z.ZodType>(
  request: Request,
  part: Part,
  _schema: T,
): z.output<T> {
  return validated.get(request)?.[part] as z.output<T>;
}
