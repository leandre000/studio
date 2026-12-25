import { can, ROLES, type Permission, type Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { newId } from '../src/ids.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface Endpoint {
  method: Method;
  path: string;
  access: 'public' | 'signed-in' | Permission;
}

let api: TestApi;
let endpoints: Endpoint[];
const NOBODY = 'nobody signed in';
const PEOPLE = [NOBODY, ...ROLES] as const;

/**
 * Calls it with something that no endpoint expects. Input is checked after permission, so
 * whoever may call it hears that the input is wrong, and nothing is changed.
 */
const knock = (who: Role | typeof NOBODY, { method, path }: Endpoint) => {
  const address = path.replaceAll(/\{\w+\}/g, '019b0000-0000-7000-8000-00000000ffff');
  const agent = request(api.server);
  const call = agent[method](`${address}?unexpected=1`).set({
    ...(who !== NOBODY && { 'x-test-role': who }),
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
  // Tries are counted by the address typed, so each call types its own.
  return method === 'get' ? call : call.send({ email: `${newId()}@example.test`, unexpected: 1 });
};

beforeAll(async () => {
  api = await startTestApi();
  const { body } = (await request(api.server)
    .get('/api/v1/openapi.json')
    .set('x-test-role', 'admin')
    .expect(200)) as { body: { paths: Record<string, Record<string, unknown>> } };
  endpoints = Object.entries(body.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, details]) => ({
      method: method as Method,
      path,
      access: (details as { 'x-access': Endpoint['access'] })['x-access'],
    })),
  );
});
afterAll(async () => {
  await api.close();
});

it('[J14] [NFR-SEC-002] every endpoint is open to the roles in the matrix, and to nobody else', async () => {
  const matrix: string[] = [];
  for (const endpoint of endpoints) {
    const allowed: string[] = [];
    for (const who of PEOPLE) {
      const { status, body } = (await knock(who, endpoint)) as {
        status: number;
        body: { code?: string };
      };
      const about = `${who}: ${endpoint.method} ${endpoint.path} answered ${status}`;
      const isAllowed = body.code === 'VALIDATION_FAILED';
      expect(isAllowed || [401, 403, 404].includes(status), about).toBe(true);
      const { access } = endpoint;
      const shouldBe =
        access === 'public' || (who !== NOBODY && (access === 'signed-in' || can([who], access)));
      expect(isAllowed, about).toBe(shouldBe);
      if (isAllowed) allowed.push(who);
    }
    const name = `${endpoint.method.toUpperCase()} ${endpoint.path}`;
    matrix.push(`${name}: ${allowed.length === PEOPLE.length ? 'everybody' : allowed.join(', ')}`);
  }
  expect(matrix.length).toBeGreaterThan(100);
  // A new endpoint, or a new role for an old one, fails here until somebody looked at this file.
  await expect(`${matrix.sort().join('\n')}\n`).toMatchFileSnapshot('./access-matrix.txt');
});

const deep = (levels: number): string => `${'{"a":'.repeat(levels)}1${'}'.repeat(levels)}`;
const BROKEN: [name: string, type: string, body: string][] = [
  ['half a JSON', 'application/json', '{"email":'],
  ['no JSON at all', 'application/json', '<a>'],
  ['a list', 'application/json', '[1,2]'],
  ['nothing', 'application/json', 'null'],
  ['very deep', 'application/json', deep(20_000)],
  ['too large', 'application/json', JSON.stringify({ text: 'a'.repeat(300_000) })],
  ['a prototype', 'application/json', '{"__proto__":{"roles":["admin"]},"constructor":{}}'],
  ['a form', 'application/x-www-form-urlencoded', 'roles[]=admin&email=a'],
  ['XML', 'text/xml', '<!DOCTYPE a [<!ENTITY b SYSTEM "file:///etc/passwd">]><a>&b;</a>'],
  ['an unknown alphabet', 'application/json; charset=klingon', '{}'],
];

it('[NFR-SEC-001] never breaks on a request that makes no sense, nor says how it works', async () => {
  const odd = ["1'%20OR%20'1'='1", '..%2F..%2Fetc%2Fpasswd', '%00', '%E0%A4%A', 'a'.repeat(5_000)];
  const wrong: string[] = [];
  // Some need nothing but the person, who has to exist.
  await api.database.admin.query(
    `INSERT INTO users (id, email, full_name, status) VALUES ($1, 'admin@example.test', 'Aline', 'active')`,
    [userIdFor('admin')],
  );
  const send = async (
    about: string,
    method: Method,
    path: string,
    type?: string,
    body?: string,
  ) => {
    const agent = request(api.server);
    const call = agent[method](path).set({
      'x-test-role': 'admin',
      'x-csrf-token': TEST_CSRF,
      origin: APP_ORIGIN,
    });
    const answer = await (type ? call.set('content-type', type).send(body) : call);
    if (answer.status >= 500 || /node_modules|\bat .*\.[jt]s:/.test(answer.text))
      wrong.push(`${method} ${path.slice(0, 80)} with ${about}: ${answer.status}`);
  };
  for (const { method, path } of endpoints) {
    const filled = path.replaceAll(/\{\w+\}/g, '019b0000-0000-7000-8000-00000000ffff');
    if (method !== 'get') {
      await Promise.all(
        BROKEN.map(([about, type, body]) => send(about, method, filled, type, body)),
      );
    }
    if (path.includes('{')) {
      await Promise.all(
        odd.map((text) => send('an odd address', method, path.replaceAll(/\{\w+\}/g, text))),
      );
    }
  }
  expect(wrong).toEqual([]);
  expect(({} as { roles?: unknown }).roles).toBeUndefined();
}, 60_000);
