import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { APP_ORIGIN, startTestApi, TEST_CSRF, type TestApi, userIdFor } from './helpers.ts';

interface Sent {
  key: string | null;
  authorization: string | null;
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
}

let api: TestApi;
let sent: Sent[];
let sentByBrevo: { key: string | null; body: unknown }[];
/** What the email service answers. */
let answer: () => Response;

const start = async (env: NodeJS.ProcessEnv) => {
  api = await startTestApi({
    env: { RESEND_API_KEY: 're_test', ...env },
    fetcher: (url, init) => {
      if (url === 'https://api.brevo.com/v3/smtp/email') {
        sentByBrevo.push({
          key: new Headers(init?.headers).get('api-key'),
          body: JSON.parse(init?.body as string) as unknown,
        });
        return Promise.resolve(answer());
      }
      expect(url).toBe('https://api.resend.com/emails');
      const headers = new Headers(init?.headers);
      sent.push({
        key: headers.get('Idempotency-Key'),
        authorization: headers.get('Authorization'),
        ...(JSON.parse(init?.body as string) as Omit<Sent, 'key' | 'authorization'>),
      });
      return Promise.resolve(answer());
    },
  });
  // The one who invites, who has to exist.
  await api.database.admin.query(
    `INSERT INTO users (id, email, full_name, status) VALUES ($1, 'office@example.test', 'Office', 'active')`,
    [userIdFor('admin')],
  );
};

const outbox = async () =>
  (
    await api.database.admin.query<{
      id: string;
      status: string;
      attempts: number;
      last_error: string | null;
      payload_enc: Buffer | null;
      wait: number;
    }>(
      `SELECT id, status, attempts, last_error, payload_enc,
              round(extract(epoch FROM next_attempt_at - now()) / 60)::int AS wait
         FROM email_outbox ORDER BY id`,
    )
  ).rows;

const invite = (email: string, fullName = 'Aline Uwase') =>
  request(api.server)
    .post('/api/v1/users')
    .set({ 'x-test-role': 'admin', Origin: APP_ORIGIN, 'X-CSRF-Token': TEST_CSRF })
    .send({ email, fullName, roles: ['student'] })
    .expect(201);

beforeEach(() => {
  sent = [];
  sentByBrevo = [];
  answer = () => Response.json({ id: 'sent' });
});
afterEach(() => api.close());

describe('[FR-NTF-001] sending email', () => {
  it('sends an invitation as soon as it is made, and forgets the link', async () => {
    await start({});
    await invite('new@example.test', 'Aline <b>Uwase</b>');
    await vi.waitFor(async () => {
      expect(await outbox()).toMatchObject([{ status: 'sent', attempts: 1, payload_enc: null }]);
    });
    const [email] = sent;
    expect(sent).toHaveLength(1);
    expect(email).toMatchObject({
      to: 'new@example.test',
      authorization: 'Bearer re_test',
      key: (await outbox())[0]?.id,
      subject: 'You are invited to the RCIL Learning Studio',
    });
    expect(email?.text).toMatch(/http:\/\/localhost:3000\/invitation#[\w-]{43}/);
    expect(email?.html).toMatch(/href="http:\/\/localhost:3000\/invitation#[\w-]{43}"/);
    expect(email?.html).toContain('Aline &lt;b&gt;Uwase');
    expect(email?.html).toContain('src="http://localhost:3000/logo-email.png" alt="RCIL"');
  });

  const BREVO = {
    BREVO_API_KEY: 'brevo_test',
    EMAIL_FROM: 'RCIL Learning Studio <studio@example.test>',
  };

  it('sends through Brevo once there is an address to send from', async () => {
    await start(BREVO);
    await invite('new@example.test');
    await vi.waitFor(async () => {
      expect(await outbox()).toMatchObject([{ status: 'sent', attempts: 1, payload_enc: null }]);
    });
    expect(sent).toEqual([]);
    expect(sentByBrevo).toMatchObject([
      {
        key: 'brevo_test',
        body: {
          sender: { name: 'RCIL Learning Studio', email: 'studio@example.test' },
          to: [{ email: 'new@example.test' }],
          subject: 'You are invited to the RCIL Learning Studio',
          headers: { IdempotencyKey: (await outbox())[0]?.id },
        },
      },
    ]);
    // Brevo leaves links alone only in plain text.
    expect(sentByBrevo[0]?.body).not.toHaveProperty('htmlContent');
    expect(sentByBrevo[0]?.body).toHaveProperty(
      'textContent',
      expect.stringMatching(/^Choose a password:\nhttp:\/\/localhost:3000\/invitation#[\w-]{43}$/m),
    );
  });

  it('takes an email that Brevo already has as sent, and keeps other problems', async () => {
    await start(BREVO);
    answer = () => Response.json({ code: 'duplicate_request', message: 'x' }, { status: 400 });
    await invite('new@example.test');
    await vi.waitFor(async () => {
      expect(await outbox()).toMatchObject([{ status: 'sent' }]);
    });
    answer = () => Response.json({ code: 'unauthorized', message: 'x' }, { status: 401 });
    await invite('second@example.test');
    await vi.waitFor(async () => {
      expect((await outbox())[1]).toMatchObject({ last_error: '401 unauthorized' });
    });
  });

  it('stays with Resend while Brevo has no address to send from', async () => {
    await start({ BREVO_API_KEY: 'brevo_test' });
    await invite('new@example.test');
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });

  it('sends nothing to the made-up people of the test site', async () => {
    await start({});
    await invite('student1@demo.invalid');
    await vi.waitFor(async () => {
      expect(await outbox()).toMatchObject([{ status: 'sent', payload_enc: null }]);
    });
    expect(sent).toEqual([]);
  });

  it('tries again later when the service refuses, without logging the address', async () => {
    await start({});
    answer = () => Response.json({ name: 'validation_error', message: 'new@…' }, { status: 403 });
    await invite('new@example.test');
    await vi.waitFor(async () => {
      expect(await outbox()).toMatchObject([
        { status: 'pending', attempts: 1, last_error: '403 validation_error', wait: 1 },
      ]);
    });
    expect((await outbox())[0]?.payload_enc).not.toBeNull();
    expect(JSON.stringify(api.logs())).not.toContain('new@example.test');

    answer = () => Response.json({ id: 'sent' });
    await api.database.admin.query('UPDATE email_outbox SET next_attempt_at = now()');
    await invite('second@example.test');
    await vi.waitFor(async () => {
      expect((await outbox()).map((email) => email.status)).toEqual(['sent', 'sent']);
    });
    // The same key, so the service can tell it is the same email.
    expect(sent[1]?.key).toBe(sent[0]?.key);
  });

  it('gives up after six tries and forgets the link', async () => {
    await start({});
    answer = () => new Response('down', { status: 503 });
    await invite('new@example.test');
    await vi.waitFor(async () => {
      expect(await outbox()).toMatchObject([{ attempts: 1, last_error: '503 no reason' }]);
    });
    await api.database.admin.query('UPDATE email_outbox SET attempts = 5, next_attempt_at = now()');
    await invite('second@example.test');
    await vi.waitFor(async () => {
      expect((await outbox())[0]).toMatchObject({
        status: 'failed',
        attempts: 6,
        payload_enc: null,
      });
    });
  });

  it('keeps emails in the queue while there is no key', async () => {
    await start({ RESEND_API_KEY: '' });
    await invite('new@example.test');
    expect(await outbox()).toMatchObject([{ status: 'pending', attempts: 0 }]);
    expect(sent).toEqual([]);
  });
});

describe('the first administrator', () => {
  const env = { FIRST_ADMIN_EMAIL: 'first@example.test', FIRST_ADMIN_NAME: 'Keza' };

  it('is invited by email when the API starts', async () => {
    await start(env);
    await vi.waitFor(() => {
      expect(sent).toMatchObject([{ to: 'first@example.test' }]);
    });
    const { rows } = await api.database.admin.query<{ role: string; full_name: string }>(
      'SELECT role, full_name FROM users JOIN user_roles ON user_id = id',
    );
    expect(rows).toEqual([{ role: 'admin', full_name: 'Keza' }]);
  });
});
