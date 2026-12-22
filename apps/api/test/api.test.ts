import { Controller, Get, Inject, Req } from '@nestjs/common';
import { can, ROLES } from '@studio/shared';
import type { Request } from 'express';
import { sql } from 'kysely';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Database } from '../src/database.ts';
import { inputOf } from '../src/endpoint.guard.ts';
import { Endpoint } from '../src/endpoint.ts';
import { callerOf } from '../src/request-context.ts';
import { APP_ORIGIN, startTestApi, userIdFor, type TestApi } from './helpers.ts';

const body = z.strictObject({ name: z.string().min(1), when: z.iso.datetime() });
const params = z.strictObject({ id: z.uuid() });

@Controller()
class SampleController {
  readonly #database: Database;

  constructor(@Inject(Database) database: Database) {
    this.#database = database;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/samples/:id',
    summary: 'Checks its input',
    access: 'public',
    params,
    query: z.strictObject({ limit: z.coerce.number().int().max(100).default(25) }),
    body,
    response: z.object({ name: z.string() }),
  })
  create(@Req() req: Request): { name: string } {
    return { name: inputOf(req, 'body', body).name };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/samples/admin',
    summary: 'For administrators',
    access: 'users.manage',
    response: z.object({ ok: z.boolean() }),
  })
  admin(): { ok: boolean } {
    return { ok: true };
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/samples/me',
    summary: 'Says who the database thinks is asking',
    access: 'signed-in',
    response: z.object({ id: z.uuid(), student: z.boolean() }),
  })
  async me(@Req() req: Request): Promise<unknown> {
    return this.#database.as(callerOf(req).identity, async (trx) => {
      const { rows } = await sql`
        SELECT app_user_id() AS id, app_has_role('student') AS student`.execute(trx);
      return rows[0];
    });
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/samples/limited',
    summary: 'Allows two calls a minute',
    access: 'public',
    rateLimits: [{ by: 'account', limit: 2, windowSeconds: 60 }],
  })
  limited(): undefined {
    return undefined;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/samples/broken/:secret',
    summary: 'Fails',
    access: 'public',
    params: z.object({ secret: z.string() }),
  })
  broken(): never {
    throw new Error('connection to 10.0.0.5 refused');
  }
}

let api: TestApi;
beforeAll(async () => {
  api = await startTestApi({ controllers: [SampleController] });
});
afterAll(() => api.close());

const id = userIdFor('student');
const good = { name: 'Quadrat 4', when: '2027-01-11T08:00:00Z' };

describe('health', () => {
  it('reports the API and the database', async () => {
    for (const path of ['/healthz', '/readyz']) {
      const response = await request(api.server).get(path).expect(200);
      expect(response.body).toEqual({ status: 'ok', db: 'ok', version: 'local' });
    }
  });

  it('stays up, but not ready, while the database cannot be reached', async () => {
    const asleep = await startTestApi({
      env: { DATABASE_URL: 'postgres://studio_app:x@127.0.0.1:1/none' },
    });
    try {
      await request(asleep.server)
        .get('/healthz')
        .expect(200, { status: 'ok', db: 'waking', version: 'local' });
      await request(asleep.server).get('/readyz').expect(503);
    } finally {
      await asleep.close();
    }
  });
});

describe('input', () => {
  it('accepts what the endpoint describes', async () => {
    const response = await request(api.server)
      .post(`/api/v1/samples/${id}?limit=5`)
      .set('Origin', APP_ORIGIN)
      .send(good);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ name: 'Quadrat 4' });
  });

  it.each([
    ['a missing field', '', { name: 'x' }, 'body.when'],
    ['an unknown field', '', { ...good, admin: true }, 'body'],
    ['an unknown query parameter', '?sort=name', good, 'query'],
    ['a value over the limit', '?limit=500', good, 'query.limit'],
  ])('refuses %s', async (_, query, input, field) => {
    const response = await request(api.server)
      .post(`/api/v1/samples/${id}${query}`)
      .set('Origin', APP_ORIGIN)
      .send(input);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field }] });
  });

  it('refuses input an endpoint does not expect', async () => {
    await request(api.server).get('/healthz?verbose=1').expect(400);
  });

  it('refuses broken JSON and very large bodies', async () => {
    const send = (text: string) =>
      request(api.server)
        .post(`/api/v1/samples/${id}`)
        .set('Origin', APP_ORIGIN)
        .type('json')
        .send(text);
    expect((await send('{"name":')).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await send(JSON.stringify({ name: 'x'.repeat(300_000) }))).status).toBe(400);
  });
});

describe('access', () => {
  it('[FR-AUTH-006] lets only the right roles through', async () => {
    await request(api.server).get('/api/v1/samples/admin').expect(401);
    for (const role of ROLES) {
      const response = await request(api.server)
        .get('/api/v1/samples/admin')
        .set('x-test-role', role);
      expect(response.status, role).toBe(can([role], 'users.manage') ? 200 : 403);
    }
  });

  it('[NFR-SEC-002] tells the database who is asking, for that request only', async () => {
    const me = () => request(api.server).get('/api/v1/samples/me');
    const [student, admin] = await Promise.all([
      me().set('x-test-role', 'student'),
      me().set('x-test-role', 'admin'),
    ]);
    expect(student.body).toEqual({ id: userIdFor('student'), student: true });
    expect(admin.body).toEqual({ id: userIdFor('admin'), student: false });
  });
});

describe('[NFR-SEC-006] rate limits', () => {
  it('counts each account apart, even behind one address', async () => {
    const call = (role: string) =>
      request(api.server).get('/api/v1/samples/limited').set('x-test-role', role);
    await call('student').expect(204);
    await call('student').expect(204);
    const refused = await call('student');
    expect(refused.status).toBe(429);
    expect(refused.body).toMatchObject({ code: 'RATE_LIMITED' });
    expect(Number(refused.get('Retry-After'))).toBeGreaterThan(0);
    await call('reviewer').expect(204);
  });
});

describe('errors and logs', () => {
  it('hides the cause from the caller and logs it under the same trace ID', async () => {
    const response = await request(api.server).get('/api/v1/samples/broken/s3cret-token');
    expect(response.status).toBe(500);
    expect(response.type).toBe('application/problem+json');
    expect(response.text).not.toContain('10.0.0.5');

    const { traceId } = response.body as { traceId: string };
    expect(response.get('X-Trace-Id')).toBe(traceId);
    const lines = api.logs().filter((line) => line['traceId'] === traceId);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatchObject({ route: '/api/v1/samples/broken/:secret', status: 500 });
    expect(JSON.stringify(lines)).not.toContain('s3cret-token');
  });

  it('answers unknown addresses with NOT_FOUND', async () => {
    const response = await request(api.server).get('/api/v1/nothing').expect(404);
    expect(response.body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('[NFR-SEC-003] sends the security headers', async () => {
    const { headers } = await request(api.server).get('/healthz');
    expect(headers).toMatchObject({
      'content-security-policy': "default-src 'none';frame-ancestors 'none'",
      'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'cache-control': 'no-store',
    });
    expect(headers).not.toHaveProperty('x-powered-by');
  });
});

describe('the API document', () => {
  it('[NFR-MNT-004] describes every endpoint from its own definition', async () => {
    const response = await request(api.server).get('/api/v1/openapi.json').expect(200);
    expect(response.body).toMatchObject({
      openapi: '3.1.0',
      paths: {
        '/healthz': { get: { security: [] } },
        '/api/v1/samples/{id}': {
          post: {
            parameters: [
              { name: 'id', in: 'path', required: true },
              { name: 'limit', in: 'query', required: false },
            ],
            requestBody: {
              content: { 'application/json': { schema: { required: ['name', 'when'] } } },
            },
          },
        },
        '/api/v1/samples/admin': { get: { 'x-access': 'users.manage' } },
      },
    });
  });

  it('is hidden in production', async () => {
    const live = await startTestApi({ env: { NODE_ENV: 'production' } });
    try {
      await request(live.server).get('/api/v1/openapi.json').expect(404);
    } finally {
      await live.close();
    }
  });
});

it('will not start with a route that skips the access rules', async () => {
  @Controller()
  class UnguardedController {
    @Get('/api/v1/open')
    open(): string {
      return 'oops';
    }
  }
  await expect(startTestApi({ controllers: [UnguardedController] })).rejects.toThrow(
    'UnguardedController.open must use @Endpoint',
  );
});
