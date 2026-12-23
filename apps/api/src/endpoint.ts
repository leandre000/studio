import {
  applyDecorators,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  SetMetadata,
} from '@nestjs/common';
import type { ErrorCode, Permission } from '@studio/shared';
import type { z } from 'zod';

const METHODS = { GET: Get, POST: Post, PUT: Put, PATCH: Patch, DELETE: Delete } as const;

export interface RateLimit {
  /**
   * `account` falls back to the address when nobody is signed in. `email` counts the
   * address typed into the form, for endpoints used before signing in.
   */
  by: 'account' | 'address' | 'email';
  limit: number;
  windowSeconds: number;
}

export interface EndpointOptions {
  method: keyof typeof METHODS;
  path: string;
  summary: string;
  /** Who may call it: anyone, anyone signed in, or holders of a permission. */
  access: 'public' | 'signed-in' | Permission;
  /** Says "not found" instead of "forbidden", for what others should not know about. */
  hidden?: true;
  /** Also open to people who still have to finish two-step sign-in. */
  beforeMfa?: true;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  /** Leave out for 204 No Content. */
  response?: z.ZodType;
  status?: number;
  rateLimits?: RateLimit[];
  /** Codes this endpoint can return, besides the ones every endpoint shares. */
  errors?: ErrorCode[];
}

export const ENDPOINT = Symbol('endpoint');

export function successStatus(options: EndpointOptions): number {
  return options.status ?? (options.response ? 200 : 204);
}

/**
 * The only way to add a route. It holds everything the guard, validation and the
 * API document need, so none of them can be forgotten: a route added with a plain
 * Nest decorator stops the API from starting.
 */
export const Endpoint = (options: EndpointOptions): MethodDecorator =>
  applyDecorators(
    METHODS[options.method](options.path),
    HttpCode(successStatus(options)),
    SetMetadata(ENDPOINT, options),
  );
