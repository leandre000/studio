import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId } from '../src/ids.ts';
import { hashPassword } from '../src/identity/passwords.ts';
import type { EmailTemplates } from '../src/outbox.ts';
import { SecretBox } from '../src/secret-box.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, type TestApi } from './helpers.ts';

const PASSWORD = 'ten quadrats by the river';
const NEW_PASSWORD = 'a longer walk to the marsh';
const LEAKED = 'password1234';
// SHA-1 of LEAKED is E6B6AFBD6D76BB5D2041542D7D2E3FAC5BB05593.
const LEAK_ANSWER =
  'FBD6D76BB5D2041542D7D2E3FAC5BB05593:12\r\n0000000000000000000000000000000000A:0';

let api: TestApi;
/** Signs in with roles in a header, for the administrator's side. */
let adminApi: TestApi;
let passwordHash: string;
const asked: string[] = [];

beforeAll(async () => {
  api = await startTestApi({
    realSessions: true,
    fetcher: (url) => {
      asked.push(url);
      return Promise.resolve(new Response(LEAK_ANSWER));
    },
  });
  passwordHash = await hashPassword(PASSWORD);
});
afterAll(() => api.close());
beforeEach(() => {
  asked.length = 0;
});

const run = async <T>(sql: string, values: unknown[] = []): Promise<T[]> =>
  (await api.database.admin.query(sql, values)).rows as T[];

let count = 0;
async function addPerson(...roles: Role[]): Promise<{ id: string; email: string }> {
  const id = newId();
  const email = `person${++count}@example.test`;
  await run(
    `INSERT INTO users (id, email, full_name, password_hash, status) VALUES ($1, $2, 'Aline', $3, 'active')`,
    [id, email, passwordHash],
  );
  for (const role of roles) await run('INSERT INTO user_roles VALUES ($1, $2)', [id, role]);
  return { id, email };
}

/** A browser: keeps its cookie, and sends the origin and CSRF token as the web app does. */
class Browser {
  cookie = '';
  csrf = '';

  async send(method: 'get' | 'post' | 'delete', path: string, body?: object) {
    const call = request(api.server)[method](`/api/v1/auth${path}`);
    if (this.cookie) call.set('Cookie', this.cookie);
    if (method !== 'get') call.set('Origin', APP_ORIGIN).set('X-CSRF-Token', this.csrf);
    const response = await call.send(body);
    const cookie = response.get('Set-Cookie')?.[0]?.split(';')[0];
    if (cookie !== undefined) {
      this.cookie = cookie;
      const session = await request(api.server).get('/api/v1/auth/session').set('Cookie', cookie);
      this.csrf = (session.body as { csrfToken?: string }).csrfToken ?? '';
    }
    return response;
  }

  signIn(email: string, password = PASSWORD) {
    return this.send('post', '/login', { email, password });
  }
}

async function signedIn(email: string): Promise<Browser> {
  const browser = new Browser();
  expect((await browser.signIn(email)).status).toBe(204);
  return browser;
}

const box = new SecretBox([['test', Buffer.alloc(32, 7)]]);
async function emailsTo(
  userId: string,
  from = api,
): Promise<{ template: keyof EmailTemplates; data: { link?: string } }[]> {
  const { rows } = await from.database.admin.query<{
    id: string;
    template: keyof EmailTemplates;
    payload_enc: Buffer;
  }>('SELECT id, template, payload_enc FROM email_outbox WHERE user_id = $1 ORDER BY id', [userId]);
  return rows.map(({ id, template, payload_enc }) => ({
    template,
    data: JSON.parse(box.open(payload_enc, id)) as { link?: string },
  }));
}
const tokenIn = (link: string | undefined): string => link?.split('#')[1] ?? '';

const actionsAbout = async (userId: string): Promise<string[]> =>
  (
    await run<{ action: string }>(
      'SELECT action FROM audit_log WHERE target_id = $1 OR actor_id = $1 ORDER BY id',
      [userId],
    )
  ).map((row) => row.action);

describe('[FR-AUTH-001] signing in', () => {
  it('starts a session in a cookie scripts cannot read', async () => {
    const { id, email } = await addPerson('student');
    const browser = new Browser();
    const response = await browser.signIn(email.toUpperCase());
    expect(response.status).toBe(204);
    const cookie = response.get('Set-Cookie')?.[0] ?? '';
    expect(cookie).toMatch(/^__Host-rcil_session=[\w-]{43};/);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
      expect(cookie).toContain(flag);
    }
    expect((await browser.send('get', '/session')).body).toMatchObject({
      user: { id, email },
      roles: ['student'],
      mfaPending: false,
    });
    expect(await actionsAbout(id)).toEqual(['auth.sign_in']);
  });

  it('keeps only a hash of the token, and logs neither it nor the password', async () => {
    const { id, email } = await addPerson('student');
    const { cookie } = await signedIn(email);
    const token = cookie.split('=')[1] ?? '';
    const stored = JSON.stringify(
      await run('SELECT s::text FROM sessions s WHERE user_id = $1', [id]),
    );
    expect(stored).not.toContain(token);
    expect(stored).not.toContain(Buffer.from(token).toString('hex'));
    const logs = JSON.stringify(api.logs());
    expect(logs).not.toContain(token);
    expect(logs).not.toContain(PASSWORD);
  });

  it('gives the same answer, as slowly, whatever is wrong', async () => {
    const { email } = await addPerson('student');
    const invited = await addPerson('student');
    await run(`UPDATE users SET status = 'invited', password_hash = NULL WHERE id = $1`, [
      invited.id,
    ]);
    const gone = await addPerson('student');
    await run(`UPDATE users SET status = 'deactivated' WHERE id = $1`, [gone.id]);
    for (const [who, password] of [
      [email, 'not the password'],
      ['nobody@example.test', PASSWORD],
      [invited.email, PASSWORD],
      [gone.email, PASSWORD],
    ] as const) {
      const startedAt = performance.now();
      const response = await new Browser().signIn(who, password);
      expect(performance.now() - startedAt, who).toBeGreaterThan(290);
      expect(response.status, who).toBe(401);
      expect(response.body, who).toMatchObject({
        code: 'AUTH_REQUIRED',
        detail: 'That email and password do not match',
      });
      expect(response.get('Set-Cookie')).toBeUndefined();
    }
  });

  it('replaces the session that was there before', async () => {
    const { email } = await addPerson('student');
    const browser = await signedIn(email);
    const before = browser.cookie;
    await browser.signIn(email);
    expect(browser.cookie).not.toBe(before);
    await request(api.server).get('/api/v1/auth/session').set('Cookie', before).expect(401);
  });

  it('[NFR-SEC-006] allows ten tries per address typed, even from different networks', async () => {
    const typed = `Someone${newId()}@example.test`;
    for (let i = 0; i < 10; i++) expect((await new Browser().signIn(typed)).status).toBe(401);
    expect((await new Browser().signIn(typed.toLowerCase())).status).toBe(429);
  }, 20_000);
});

describe('[FR-AUTH-008] lockout', () => {
  const fail = (email: string) => new Browser().signIn(email, 'not the password');
  const lockOf = async (id: string) =>
    (
      await run<{ minutes: number; lock_count: number }>(
        `SELECT round(extract(epoch FROM locked_until - now()) / 60)::int AS minutes, lock_count
           FROM users WHERE id = $1`,
        [id],
      )
    )[0];

  it('locks after five failures, tells the person, and refuses even the right password', async () => {
    const { id, email } = await addPerson('student');
    // At the same time, so tries cannot slip past the count.
    await Promise.all(Array.from({ length: 5 }, () => fail(email)));
    expect(await lockOf(id)).toEqual({ minutes: 15, lock_count: 1 });
    expect((await new Browser().signIn(email)).status).toBe(401);
    expect((await emailsTo(id)).map((sent) => sent.template)).toEqual(['account_locked']);
    expect((await actionsAbout(id)).filter((action) => action === 'auth.locked')).toHaveLength(1);

    // Once it ends, signing in works and the count starts again.
    await run(`UPDATE users SET locked_until = now() WHERE id = $1`, [id]);
    await signedIn(email);
    expect(await lockOf(id)).toEqual({ minutes: null, lock_count: 0 });
  });

  it('doubles each time, up to 16 hours', async () => {
    const { id } = await addPerson('student');
    const minutes: (number | undefined)[] = [];
    for (let lock = 0; lock < 8; lock++) {
      await run(`UPDATE users SET locked_until = NULL WHERE id = $1`, [id]);
      for (let i = 0; i < 5; i++) await run('SELECT auth_record_failure($1)', [id]);
      minutes.push((await lockOf(id))?.minutes);
    }
    expect(minutes).toEqual([15, 30, 60, 120, 240, 480, 960, 960]);
  });

  it('forgets failures older than 15 minutes', async () => {
    const { id } = await addPerson('student');
    for (let i = 0; i < 4; i++) await run('SELECT auth_record_failure($1)', [id]);
    await run(`UPDATE users SET first_failed_at = now() - interval '16 minutes' WHERE id = $1`, [
      id,
    ]);
    await run('SELECT auth_record_failure($1)', [id]);
    expect((await lockOf(id))?.lock_count).toBe(0);
  });
});

describe('sessions', () => {
  it.each([
    ['student', '30 days', '7 days'],
    ['funder', '12 hours', '30 minutes'],
  ] as const)('a %s session lasts %s, or %s unused', async (role, longest, idle) => {
    const { id, email } = await addPerson(role);
    const browser = await signedIn(email);
    const status = async () => (await browser.send('get', '/session')).status;
    const [row] = await run<{ exact: boolean }>(
      `SELECT expires_at = created_at + $2::interval AS exact FROM sessions WHERE user_id = $1`,
      [id, longest],
    );
    expect(row?.exact).toBe(true);

    const unusedFor = (time: string, spare = '0') =>
      run(
        `UPDATE sessions SET last_seen_at = now() - $2::interval + $3::interval WHERE user_id = $1`,
        [id, time, spare],
      );
    await unusedFor(idle, '1 minute');
    expect(await status()).toBe(200);
    // That request counted as use.
    const [seen] = await run<{ recent: boolean }>(
      `SELECT last_seen_at > now() - interval '10 seconds' AS recent FROM sessions WHERE user_id = $1`,
      [id],
    );
    expect(seen?.recent).toBe(true);
    await unusedFor(idle);
    expect(await status()).toBe(401);

    await unusedFor('0');
    await run(`UPDATE sessions SET expires_at = now() WHERE user_id = $1`, [id]);
    expect(await status()).toBe(401);
  });

  it('ends at once when the account is turned off', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    await run(`UPDATE users SET status = 'deactivated' WHERE id = $1`, [id]);
    expect((await browser.send('get', '/session')).status).toBe(401);
  });

  it('signing out ends it, on the server too', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    const { cookie } = browser;
    expect((await browser.send('post', '/logout')).status).toBe(204);
    expect(browser.cookie).toBe('__Host-rcil_session=');
    await request(api.server).get('/api/v1/auth/session').set('Cookie', cookie).expect(401);
    expect(await actionsAbout(id)).toEqual(['auth.sign_in', 'auth.sign_out']);
  });

  it('[FR-AUTH-009] lists your own and ends the one you choose', async () => {
    const { email } = await addPerson('student');
    const [here, there] = [await signedIn(email), await signedIn(email)];
    const other = await signedIn((await addPerson('student')).email);
    const list = async (browser: Browser) =>
      (
        (await browser.send('get', '/sessions')).body as {
          sessions: { id: string; current: boolean }[];
        }
      ).sessions;

    expect(await list(here)).toHaveLength(2);
    const elsewhere = (await list(here)).find((session) => !session.current)?.id ?? '';
    // Someone else cannot end it, and learns nothing by trying.
    expect((await other.send('delete', `/sessions/${elsewhere}`)).status).toBe(404);
    expect((await here.send('delete', `/sessions/${elsewhere}`)).status).toBe(204);
    expect((await there.send('get', '/session')).status).toBe(401);
    expect(await list(here)).toHaveLength(1);
  });
});

describe('[FR-AUTH-005] staff who have not set up two-step sign-in', () => {
  it.each(['reviewer', 'course_lead', 'admin'] as const)('%s can only sign out', async (role) => {
    const browser = await signedIn((await addPerson(role)).email);
    expect((await browser.send('get', '/session')).body).toMatchObject({ mfaPending: true });
    const refused = await browser.send('get', '/sessions');
    expect(refused.status).toBe(401);
    expect(refused.body).toMatchObject({ code: 'AUTH_MFA_REQUIRED' });
    expect((await browser.send('post', '/logout')).status).toBe(204);
  });
});

describe('changes sent from somewhere else', () => {
  it('are refused without the right origin or CSRF token', async () => {
    const browser = await signedIn((await addPerson('student')).email);
    const logout = (headers: Record<string, string>) =>
      request(api.server).post('/api/v1/auth/logout').set('Cookie', browser.cookie).set(headers);
    const token = { 'X-CSRF-Token': browser.csrf };
    await logout(token).expect(403);
    await logout({ ...token, Origin: 'https://evil.example' }).expect(403);
    await logout({ Origin: APP_ORIGIN }).expect(403);
    await logout({ Origin: APP_ORIGIN, 'X-CSRF-Token': 'x'.repeat(43) }).expect(403);
    await logout({ ...token, Origin: APP_ORIGIN }).expect(204);
  });

  it('cannot sign someone in', async () => {
    const { email } = await addPerson('student');
    await request(api.server)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email, password: PASSWORD })
      .expect(403);
  });
});

describe('[FR-AUTH-004] resetting a password', () => {
  const ask = (email: string) => new Browser().send('post', '/password/forgot', { email });
  const reset = (token: string, password = NEW_PASSWORD, browser = new Browser()) =>
    browser.send('post', '/password/reset', { token, password });
  const latestToken = async (id: string) =>
    tokenIn(
      (await emailsTo(id)).filter((sent) => sent.template === 'password_reset').at(-1)?.data.link,
    );

  it('changes it once, signs out everywhere else, and says so by email', async () => {
    const { id, email } = await addPerson('student');
    const elsewhere = await signedIn(email);
    expect((await ask(email)).status).toBe(204);
    const token = await latestToken(id);

    const browser = new Browser();
    expect((await reset(token, NEW_PASSWORD, browser)).status).toBe(204);
    expect((await browser.send('get', '/session')).status).toBe(200);
    expect((await elsewhere.send('get', '/session')).status).toBe(401);
    expect((await reset(token)).status).toBe(404);
    expect((await new Browser().signIn(email)).status).toBe(401);
    expect((await new Browser().signIn(email, NEW_PASSWORD)).status).toBe(204);
    expect((await emailsTo(id)).map((sent) => sent.template)).toEqual([
      'password_reset',
      'password_changed',
    ]);
  });

  it('says the same, and sends nothing, for an address with no account', async () => {
    const before = await run('SELECT id FROM email_outbox');
    const startedAt = performance.now();
    expect((await ask('nobody@example.test')).status).toBe(204);
    expect(performance.now() - startedAt).toBeGreaterThan(290);
    expect(await run('SELECT id FROM email_outbox')).toEqual(before);
  });

  it('refuses a link that is old, replaced or made up', async () => {
    const { id, email } = await addPerson('student');
    await ask(email);
    const first = await latestToken(id);
    await ask(email);
    const second = await latestToken(id);
    expect((await reset(first)).status).toBe(404);
    await run(
      `UPDATE password_resets SET expires_at = now() WHERE user_id = $1 AND used_at IS NULL`,
      [id],
    );
    expect((await reset(second)).status).toBe(404);
    expect((await reset('x'.repeat(43))).status).toBe(404);
  });

  it('refuses short and leaked passwords without using up the link', async () => {
    const { id, email } = await addPerson('student');
    await ask(email);
    const token = await latestToken(id);
    expect((await reset(token, 'too short')).status).toBe(400);
    expect((await reset(token, LEAKED)).body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [
        { field: 'body.password', message: expect.stringContaining('known leak') as string },
      ],
    });
    // Only the start of the hash is ever sent.
    expect(asked).toEqual(['https://api.pwnedpasswords.com/range/E6B6A']);
    expect((await reset(token)).status).toBe(204);
  });

  it('still works while the leak check is down', async () => {
    const offline = await startTestApi({
      realSessions: true,
      fetcher: () => Promise.reject(new Error('no network')),
    });
    try {
      const response = await request(offline.server)
        .post('/api/v1/auth/password/reset')
        .set('Origin', APP_ORIGIN)
        .send({ token: 'x'.repeat(43), password: LEAKED });
      // Past the leak check, and refused only because the link is made up.
      expect(response.status).toBe(404);
      expect(JSON.stringify(offline.logs())).toContain('leaked password check failed');
    } finally {
      await offline.close();
    }
  });
});

describe('[FR-AUTH-002] invitations', () => {
  const admin = { id: '' };
  beforeAll(async () => {
    adminApi = await startTestApi();
    admin.id = '019b0000-0000-7000-8000-000000000003';
    await adminApi.database.admin.query(
      `INSERT INTO users (id, email, full_name, status) VALUES ($1, 'lead@example.test', 'Dr. Mukamana', 'active')`,
      [admin.id],
    );
  });
  afterAll(() => adminApi.close());

  const post = (path: string, body: object, role = '') =>
    request(adminApi.server)
      .post(`/api/v1${path}`)
      .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': TEST_CSRF, 'x-test-role': role })
      .send(body);
  const invite = (email: string, roles = ['student']) =>
    post('/users', { email, fullName: 'Aline Uwase', roles }, 'admin');
  const linkFor = async (id: string) => tokenIn((await emailsTo(id, adminApi))[0]?.data.link);

  it('makes an account that opens once, from the emailed link', async () => {
    const response = await invite('aline@example.test', ['student', 'reviewer', 'student']);
    expect(response.status).toBe(201);
    const { id } = response.body as { id: string };
    const token = await linkFor(id);
    const found = await post('/auth/invitations/find', { token }).expect(200);
    expect(found.body).toMatchObject({
      email: 'aline@example.test',
      fullName: 'Aline Uwase',
      invitedBy: 'Dr. Mukamana',
    });

    const accepted = await post('/auth/invitations/accept', { token, password: PASSWORD });
    expect(accepted.status).toBe(204);
    expect(accepted.get('Set-Cookie')?.[0]).toContain('__Host-rcil_session=');
    const { rows } = await adminApi.database.admin.query(
      `SELECT status, email_verified_at IS NOT NULL AS verified,
              ARRAY(SELECT role FROM user_roles WHERE user_id = u.id ORDER BY role) AS roles
         FROM users u WHERE id = $1`,
      [id],
    );
    // [FR-AUTH-003] and [FR-AUTH-007]
    expect(rows).toEqual([{ status: 'active', verified: true, roles: ['reviewer', 'student'] }]);
    await post('/auth/invitations/find', { token }).expect(404);
    await post('/auth/invitations/accept', { token, password: PASSWORD }).expect(404);
  });

  it('stops working after 48 hours or when withdrawn', async () => {
    for (const [name, change] of [
      ['late', `expires_at = now()`],
      ['withdrawn', `revoked_at = now()`],
    ] as const) {
      const { id } = (await invite(`${name}@example.test`)).body as { id: string };
      const token = await linkFor(id);
      await post('/auth/invitations/find', { token }).expect(200);
      await adminApi.database.admin.query(`UPDATE invitations SET ${change} WHERE user_id = $1`, [
        id,
      ]);
      await post('/auth/invitations/accept', { token, password: PASSWORD }).expect(404);
    }
  });

  it('refuses an address that has an account, in any capitals', async () => {
    await invite('twice@example.test').expect(201);
    const again = await invite('Twice@Example.test');
    expect(again.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'body.email' }],
    });
  });

  it('can be sent only by administrators, and the database agrees', async () => {
    const body = { email: 'x@example.test', fullName: 'X', roles: ['admin'] };
    for (const role of ['student', 'reviewer', 'course_lead', 'funder']) {
      await post('/users', body, role).expect(403);
    }
    await expect(
      adminApi.database.app.query(
        `SELECT auth_invite_user(gen_random_uuid(), 'x@example.test', 'X', '{admin}', gen_random_uuid(), 'x')`,
      ),
    ).rejects.toThrow('Only administrators');
  });
});
