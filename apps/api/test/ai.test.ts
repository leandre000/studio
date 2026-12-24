import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import type { Socket } from 'node:net';
import { runSeed } from '@studio/db/migrations';
import { ROLES } from '@studio/shared';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiGateway, DisabledAdapter, type AiRequest } from '../src/ai/gateway.ts';
import { Database } from '../src/database.ts';
import { ALLOWED_HOSTS, fetchAllowed } from '../src/egress.ts';
import type { Identity } from '../src/request-context.ts';
import { startTestApi, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
let database: Database;
const student: Identity = { userId: userIdFor('student'), roles: ['student'] };

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await api.database.admin.query(
    `INSERT INTO users (id, email, full_name, password_hash) VALUES ($1, 'aline@example.test', 'Aline', 'x')`,
    [student.userId],
  );
  await api.database.admin.query('INSERT INTO user_prefs (user_id) VALUES ($1)', [student.userId]);
  database = new Database(api.database.appUrl, 1, pino({ level: 'silent' }));
});
afterAll(async () => {
  await database.close();
  await api.close();
});

const question: AiRequest = {
  capability: 'explain_feedback',
  scope: 'workbook_section',
  purpose: 'Explain a reviewer comment',
  text: 'We placed ten quadrats.',
};

const setting = (key: string, value: unknown) =>
  api.database.admin.query('UPDATE settings SET value = $2 WHERE key = $1', [
    key,
    JSON.stringify(value),
  ]);
const optIn = (value: boolean) =>
  api.database.admin.query('UPDATE user_prefs SET ai_opt_in = $1', [value]);
const auditEntries = async () =>
  (
    await api.database.admin.query(
      `SELECT actor_id, detail FROM audit_log WHERE action = 'ai.request'`,
    )
  ).rows as { actor_id: string; detail: unknown }[];

async function openEveryGate(): Promise<void> {
  await setting('ai.enabled', true);
  await setting('ai.capabilities', { [question.capability]: ['student'] });
  await optIn(true);
}

describe('[J23] AI in this version', () => {
  it('[FR-AIR-001] stays off even when every setting says on', async () => {
    await openEveryGate();
    const gateway = new AiGateway(database, new DisabledAdapter());
    expect(await gateway.isEnabled(question.capability, student)).toBe(false);
    await expect(gateway.invoke(question, student)).rejects.toMatchObject({ code: 'AI_DISABLED' });
    expect(await auditEntries()).toEqual([]);
  });

  it('tells administrators, and nobody else, that it is off', async () => {
    for (const role of ROLES) {
      const response = await request(api.server).get('/api/v1/ai/status').set('x-test-role', role);
      expect(response.status, role).toBe(role === 'admin' ? 200 : 403);
      if (role === 'admin') expect(response.body).toEqual({ enabled: false });
    }
  });

  it('[FR-AIR-004] [FR-AIR-006] has no address that makes a service account or calls an AI', async () => {
    const response = await request(api.server).get('/api/v1/openapi.json').expect(200);
    const paths = Object.keys((response.body as { paths: object }).paths);
    expect(paths.filter((path) => /\/ai\b|principal|service/.test(path))).toEqual([
      '/api/v1/ai/status',
    ]);
  });

  it('connects to nothing but its own database', async () => {
    const reached = new Set<string>();
    const watch = (message: unknown): void => {
      const { socket } = message as { socket: Socket };
      socket.on('connectionAttempt', (address: string) => reached.add(address));
    };
    subscribe('net.client.socket', watch);
    // A new API, so that starting up is watched too.
    const fresh = await startTestApi();
    try {
      await request(fresh.server).get('/readyz').expect(200);
      await request(fresh.server).get('/api/v1/ai/status').set('x-test-role', 'admin').expect(200);
    } finally {
      await fresh.close();
      unsubscribe('net.client.socket', watch);
    }
    expect(reached.size).toBeGreaterThan(0);
    for (const address of reached) expect(['127.0.0.1', '::1']).toContain(address);
  });
});

/** What a provider added later would meet. Nothing here leaves the test. */
describe('the gates in front of a future provider', () => {
  const sent: AiRequest[] = [];
  const gatewayWithProvider = () =>
    new AiGateway(database, {
      model: 'pretend-model',
      invoke: (sentRequest) => {
        sent.push(sentRequest);
        return Promise.resolve('An answer');
      },
    });

  beforeEach(async () => {
    sent.length = 0;
    await openEveryGate();
  });

  it.each([
    ['the main switch is off', () => setting('ai.enabled', false)],
    ['the main switch is not a plain yes', () => setting('ai.enabled', 'true')],
    ['the capability is not listed', () => setting('ai.capabilities', {})],
    ['the role is not allowed', () => setting('ai.capabilities', { explain_feedback: ['admin'] })],
    ['the list cannot be read', () => setting('ai.capabilities', { explain_feedback: 'student' })],
    ['[FR-AIR-003] the person has not opted in', () => optIn(false)],
  ])('sends nothing when %s', async (_, close) => {
    await close();
    await expect(gatewayWithProvider().invoke(question, student)).rejects.toMatchObject({
      code: 'AI_DISABLED',
    });
    expect(sent).toEqual([]);
    expect(await auditEntries()).toEqual([]);
  });

  it('[FR-AIR-005] records who asked and why, without the text, before sending', async () => {
    expect(await gatewayWithProvider().invoke(question, student)).toBe('An answer');
    expect(sent).toEqual([question]);
    const { capability, scope, purpose } = question;
    expect(await auditEntries()).toEqual([
      { actor_id: student.userId, detail: { capability, scope, purpose, model: 'pretend-model' } },
    ]);
  });
});

describe('calls to other hosts', () => {
  it('allows only the leaked password check and the email services', () => {
    expect([...ALLOWED_HOSTS]).toEqual([
      'api.pwnedpasswords.com',
      'api.brevo.com',
      'api.resend.com',
    ]);
  });

  it.each([
    'https://api.example.test/v1?key=s3cret',
    'http://listed.test/',
    'https://listed.test.evil.test/',
  ])('refuses %s', async (url) => {
    const call = fetchAllowed(url, {}, new Set(['listed.test']));
    await expect(call).rejects.toThrow('are not allowed');
    await expect(call).rejects.not.toThrow('s3cret');
  });
});
