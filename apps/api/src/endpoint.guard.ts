import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { can } from '@studio/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { ENDPOINT, type EndpointOptions } from './endpoint.ts';
import { Problem, type FieldError } from './problem.ts';
import type { RateLimits } from './rate-limits.ts';
import { contextOf, type Identity } from './request-context.ts';

/** Finds out who is asking. The identity module supplies the real one. */
export type IdentityReader = (request: Request) => Promise<Identity | null>;

const validated = new WeakMap<Request, Record<Part, unknown>>();
const PARTS = ['params', 'query', 'body'] as const;
type Part = (typeof PARTS)[number];

/** Checks every request in a fixed order: who, how often, allowed or not, well formed or not. */
export class EndpointGuard implements CanActivate {
  readonly #readIdentity: IdentityReader;
  readonly #rateLimits: RateLimits;

  constructor(readIdentity: IdentityReader, rateLimits: RateLimits) {
    this.#readIdentity = readIdentity;
    this.#rateLimits = rateLimits;
  }

  async canActivate(execution: ExecutionContext): Promise<boolean> {
    const request = execution.switchToHttp().getRequest<Request>();
    const endpoint = Reflect.getMetadata(ENDPOINT, execution.getHandler()) as EndpointOptions;
    const context = contextOf(request);
    context.route = (request.route as { path: string }).path;
    context.identity = await this.#readIdentity(request);

    await this.#rateLimits.check(`${endpoint.method} ${context.route}`, endpoint.rateLimits ?? [], {
      userId: context.identity?.userId,
      address: request.ip ?? 'unknown',
    });

    if (endpoint.access !== 'public') {
      if (!context.identity) throw new Problem('AUTH_REQUIRED');
      if (endpoint.access !== 'signed-in' && !can(context.identity.roles, endpoint.access)) {
        throw new Problem('FORBIDDEN');
      }
    }

    validated.set(request, parse(request, endpoint));
    return true;
  }
}

function parse(request: Request, endpoint: EndpointOptions): Record<Part, unknown> {
  const errors: FieldError[] = [];
  const values: Record<Part, unknown> = { params: undefined, query: undefined, body: undefined };
  for (const part of PARTS) {
    const schema: z.ZodType | undefined = endpoint[part];
    const input: unknown = request[part];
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
