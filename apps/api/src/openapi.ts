import type { INestApplication } from '@nestjs/common';
import { DiscoveryService, MetadataScanner } from '@nestjs/core';
import { ERROR_CODES, type ErrorCode } from '@studio/shared';
import { z } from 'zod';
import { ENDPOINT, successStatus, type EndpointOptions } from './endpoint.ts';
import { Problem } from './problem.ts';

const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  detail: z.string(),
  code: z.enum(ERROR_CODES),
  traceId: z.uuid(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});

/** Every route in the app. Throws if one was added without `@Endpoint`. */
export function listEndpoints(app: INestApplication): EndpointOptions[] {
  const scanner = new MetadataScanner();
  return app
    .get(DiscoveryService)
    .getControllers()
    .flatMap(({ instance, name }) => {
      const prototype = Object.getPrototypeOf(instance) as Record<string, object>;
      return scanner.getAllMethodNames(prototype).flatMap((method) => {
        const handler = prototype[method] ?? {};
        if (!Reflect.hasMetadata('path', handler)) return [];
        const endpoint = Reflect.getMetadata(ENDPOINT, handler) as EndpointOptions | undefined;
        if (!endpoint) throw new Error(`${name}.${method} must use @Endpoint`);
        return [endpoint];
      });
    });
}

const jsonSchema = (schema: z.ZodType, io: 'input' | 'output'): object => {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, { io, target: 'draft-2020-12' });
  return rest;
};

function parameters(schema: z.ZodObject | undefined, location: 'path' | 'query'): object[] {
  return Object.entries(schema?.shape ?? {}).map(([name, field]) => ({
    name,
    in: location,
    required: location === 'path' || !(field as z.ZodType).safeParse(undefined).success,
    schema: jsonSchema(field as z.ZodType, 'input'),
  }));
}

function errorCodes(endpoint: EndpointOptions): ErrorCode[] {
  const codes: ErrorCode[] = ['VALIDATION_FAILED', 'INTERNAL', ...(endpoint.errors ?? [])];
  if (endpoint.access !== 'public') codes.push('AUTH_REQUIRED');
  if (endpoint.access !== 'public' && endpoint.access !== 'signed-in') codes.push('FORBIDDEN');
  if (endpoint.rateLimits) codes.push('RATE_LIMITED');
  return codes;
}

function describe(endpoint: EndpointOptions): object {
  const byStatus = Map.groupBy(errorCodes(endpoint), (code) => new Problem(code).status);
  const responses: Record<string, object> = {
    [successStatus(endpoint)]: endpoint.response
      ? {
          description: 'Success',
          content: { 'application/json': { schema: jsonSchema(endpoint.response, 'output') } },
        }
      : { description: 'Success, with nothing to return' },
  };
  for (const [status, codes] of byStatus) {
    responses[status] = {
      description: codes.join(', '),
      content: {
        'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } },
      },
    };
  }
  return {
    summary: endpoint.summary,
    'x-access': endpoint.access,
    security: endpoint.access === 'public' ? [] : [{ session: [] }],
    parameters: [...parameters(endpoint.params, 'path'), ...parameters(endpoint.query, 'query')],
    ...(endpoint.body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: jsonSchema(endpoint.body, 'input') } },
      },
    }),
    responses,
  };
}

/** OpenAPI 3.1, built from the same definitions that guard and check each request. */
export function buildOpenApi(endpoints: readonly EndpointOptions[]): object {
  const paths: Record<string, Record<string, object>> = {};
  for (const endpoint of endpoints) {
    const path = endpoint.path.replace(/:(\w+)/g, '{$1}');
    paths[path] = { ...paths[path], [endpoint.method.toLowerCase()]: describe(endpoint) };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'RCIL Learning Studio API', version: '1' },
    paths,
    components: {
      schemas: { Problem: jsonSchema(problemSchema, 'output') },
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: '__Host-rcil_session' } },
    },
  };
}
