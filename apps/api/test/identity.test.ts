import { setTimeout } from 'node:timers/promises';
import { PRIVACY_NOTICE_VERSION, type Role } from '@studio/shared';
import { generate } from 'otplib';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Database } from '../src/database.ts';
import { newId } from '../src/ids.ts';
import { hashPassword } from '../src/identity/passwords.ts';
import { PeopleService } from '../src/identity/people.service.ts';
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
      mfa: 'done',
    });
    expect(await actionsAbout(id)).toEqual(['auth.sign_in']);
  });

  it('[NFR-SEC-001] keeps only a hash of the token, and logs neither it nor the password', async () => {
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

  it('[NFR-SEC-006] lets 75 people behind one address in at the same time', async () => {
    const people = await Promise.all(Array.from({ length: 75 }, () => addPerson('student')));
    const answers = await Promise.all(
      people.map(({ email }) =>
        request(api.server)
          .post('/api/v1/auth/login')
          .set('Origin', APP_ORIGIN)
          .send({ email, password: PASSWORD }),
      ),
    );
    expect(answers.map(({ status }) => status)).toEqual(people.map(() => 204));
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

describe('[J2] [FR-AUTH-005] two-step sign-in', () => {
  const STAFF = ['reviewer', 'course_lead', 'admin'] as const;
  /** The code an authenticator app shows, now or some 30-second steps away. */
  const codeAt = async (secret: string, steps = 0): Promise<string> => {
    // Not in the last second of a step, or it could change before the API sees the code.
    const left = 30_000 - (Date.now() % 30_000);
    // Timers can fire a millisecond early, which would be the old step after all.
    if (left < 1_000) await setTimeout(left + 10);
    return generate({ secret, epoch: Math.floor(Date.now() / 1000) + steps * 30 });
  };
  const stateOf = async (browser: Browser) =>
    ((await browser.send('get', '/session')).body as { mfa: string }).mfa;
  const verify = (browser: Browser, body: object) => browser.send('post', '/mfa/verify', body);

  async function setUp(browser: Browser): Promise<{ secret: string; codes: string[] }> {
    const { secret } = (await browser.send('post', '/mfa/enroll')).body as { secret: string };
    const confirmed = await browser.send('post', '/mfa/confirm', {
      code: await codeAt(secret, -1),
    });
    expect(confirmed.status).toBe(200);
    return { secret, codes: (confirmed.body as { recoveryCodes: string[] }).recoveryCodes };
  }

  it.each(STAFF)('%s can open nothing until it is set up', async (role) => {
    const { id, email } = await addPerson(role);
    const browser = await signedIn(email);
    expect(await stateOf(browser)).toBe('set_up');
    const refused = await browser.send('get', '/sessions');
    expect(refused.status).toBe(401);
    expect(refused.body).toMatchObject({ code: 'AUTH_MFA_REQUIRED' });

    const before = browser.cookie;
    const { codes } = await setUp(browser);
    expect(await stateOf(browser)).toBe('done');
    expect((await browser.send('get', '/sessions')).status).toBe(200);
    // The session got a new token, so a copy taken before is worth nothing.
    await request(api.server).get('/api/v1/auth/session').set('Cookie', before).expect(401);
    expect(new Set(codes).size).toBe(10);
    expect((await emailsTo(id)).map((sent) => sent.template)).toEqual(['mfa_on']);
  });

  it('asks for a code at every sign-in, and takes each code once', async () => {
    const { id, email } = await addPerson('reviewer');
    const { secret } = await setUp(await signedIn(email));
    const browser = await signedIn(email);
    expect(await stateOf(browser)).toBe('verify');
    expect((await browser.send('get', '/sessions')).status).toBe(401);
    // Not a way round it.
    expect((await browser.send('post', '/mfa/enroll')).status).toBe(403);

    const code = await codeAt(secret);
    expect((await verify(browser, { code: `${code.slice(0, 3)} ${code.slice(3)}` })).status).toBe(
      204,
    );
    expect(await stateOf(browser)).toBe('done');
    const second = await signedIn(email);
    expect((await verify(second, { code })).status).toBe(400);
    expect((await verify(second, { code: await codeAt(secret, 1) })).status).toBe(204);
    expect(await actionsAbout(id)).toEqual([
      'auth.sign_in',
      'auth.mfa_on',
      'auth.sign_in',
      'auth.mfa_passed',
      'auth.sign_in',
      'auth.mfa_failed',
      'auth.mfa_passed',
    ]);
  });

  it('refuses a code more than one step early or late', async () => {
    const { email } = await addPerson('reviewer');
    const { secret } = await setUp(await signedIn(email));
    const browser = await signedIn(email);
    for (const steps of [-3, 3]) {
      expect((await verify(browser, { code: await codeAt(secret, steps) })).status).toBe(400);
    }
  });

  it('takes each recovery code once, however it is typed', async () => {
    const { email } = await addPerson('course_lead');
    const { codes } = await setUp(await signedIn(email));
    const [first = '', second = ''] = codes;
    const typed = first.toLowerCase().replaceAll('-', ' ');
    expect((await verify(await signedIn(email), { recoveryCode: typed })).status).toBe(204);
    expect((await verify(await signedIn(email), { recoveryCode: first })).status).toBe(400);
    expect((await verify(await signedIn(email), { recoveryCode: second })).status).toBe(204);
  });

  it('takes a code once, also when it arrives four times at the same moment', async () => {
    const { email } = await addPerson('reviewer');
    const { secret, codes } = await setUp(await signedIn(email));
    for (const body of [{ recoveryCode: codes[0] }, { code: await codeAt(secret, 1) }]) {
      const browsers = await Promise.all(Array.from({ length: 4 }, () => signedIn(email)));
      const answers = await Promise.all(browsers.map((browser) => verify(browser, body)));
      expect(answers.map(({ status }) => status).sort()).toEqual([204, 400, 400, 400]);
    }
  });

  it('locks after five wrong codes, even when the password is typed again in between', async () => {
    const { id, email } = await addPerson('admin');
    const { secret } = await setUp(await signedIn(email));
    for (let i = 0; i < 5; i++) {
      const status = (await verify(await signedIn(email), { recoveryCode: 'x'.repeat(16) })).status;
      expect(status).toBe(400);
    }
    expect((await new Browser().signIn(email)).status).toBe(401);
    expect((await emailsTo(id)).at(-1)?.template).toBe('account_locked');

    // A session waiting for its code is stopped too, even by the right one.
    await run('UPDATE users SET locked_until = NULL WHERE id = $1', [id]);
    const waiting = await signedIn(email);
    await run(`UPDATE users SET locked_until = now() + interval '1 hour' WHERE id = $1`, [id]);
    expect((await verify(waiting, { code: await codeAt(secret) })).status).toBe(400);
  });

  it('[NFR-SEC-004] keeps the secret and the recovery codes unreadable in the database', async () => {
    const { id, email } = await addPerson('reviewer');
    const { secret, codes } = await setUp(await signedIn(email));
    const [user] = await run<{ mfa_secret_enc: Buffer }>(
      'SELECT mfa_secret_enc FROM users WHERE id = $1',
      [id],
    );
    expect(user?.mfa_secret_enc.toString('latin1')).not.toContain(secret);
    const stored = JSON.stringify(
      await run('SELECT code_hash FROM mfa_recovery_codes WHERE user_id = $1', [id]),
    );
    expect(stored).not.toContain(codes[0]?.replaceAll('-', ''));
  });

  it('is asked for after a password reset as well', async () => {
    const { id, email } = await addPerson('student');
    await setUp(await signedIn(email));
    await new Browser().send('post', '/password/forgot', { email });
    const token = tokenIn((await emailsTo(id)).at(-1)?.data.link);
    const browser = new Browser();
    await browser.send('post', '/password/reset', { token, password: NEW_PASSWORD });
    expect(await stateOf(browser)).toBe('verify');
  });

  it('is optional for students, who can turn it off with their password', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    expect(await stateOf(browser)).toBe('done');
    await setUp(browser);
    expect((await browser.send('post', '/mfa/off', { password: 'not the password' })).status).toBe(
      400,
    );
    expect((await browser.send('post', '/mfa/off', { password: PASSWORD })).status).toBe(204);
    expect(await stateOf(await signedIn(email))).toBe('done');
    expect((await emailsTo(id)).at(-1)?.template).toBe('mfa_off');
  });

  it.each(STAFF)('%s cannot turn it off', async (role) => {
    const browser = await signedIn((await addPerson(role)).email);
    await setUp(browser);
    expect((await browser.send('post', '/mfa/off', { password: PASSWORD })).status).toBe(403);
    expect(await stateOf(browser)).toBe('done');
  });

  it('can be reset by another administrator, which also signs the person out', async () => {
    const lost = await addPerson('reviewer');
    const theirs = await signedIn(lost.email);
    await setUp(theirs);
    const { id, email } = await addPerson('admin');
    const admin = await signedIn(email);
    await setUp(admin);
    const reset = (browser: Browser, who: string) =>
      request(api.server)
        .delete(`/api/v1/users/${who}/mfa`)
        .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': browser.csrf, Cookie: browser.cookie });
    expect((await reset(theirs, id)).status).toBe(403);
    expect((await reset(admin, id)).status).toBe(403);
    expect((await reset(admin, lost.id)).status).toBe(204);
    expect((await theirs.send('get', '/session')).status).toBe(401);
    expect(await stateOf(await signedIn(lost.email))).toBe('set_up');
  });
});

describe('[NFR-CMP-001] the privacy notice', () => {
  const accepted = async (browser: Browser) =>
    ((await browser.send('get', '/session')).body as { privacyAccepted: boolean }).privacyAccepted;

  it('is accepted once, for the version that was shown', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    expect(await accepted(browser)).toBe(false);
    const old = await browser.send('post', '/privacy/accept', { version: 'an older one' });
    expect(old.status).toBe(400);
    for (let i = 0; i < 2; i++) {
      const answer = await browser.send('post', '/privacy/accept', {
        version: PRIVACY_NOTICE_VERSION,
      });
      expect(answer.status).toBe(204);
    }
    expect(await accepted(await signedIn(email))).toBe(true);
    expect(await run('SELECT kind FROM consents WHERE user_id = $1', [id])).toHaveLength(1);
  });
});

describe('your own account', () => {
  const change = (browser: Browser, body: object) =>
    request(api.server)
      .patch('/api/v1/me')
      .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': browser.csrf, Cookie: browser.cookie })
      .send(body);
  const session = async (browser: Browser) =>
    (await browser.send('get', '/session')).body as object;

  it('keeps a new name and look, one at a time or together', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    expect(await session(browser)).toMatchObject({
      mfaEnabled: false,
      appearance: { theme: 'system', calmMode: false, reduceEffects: false, dataSaver: false },
    });
    expect(await session(browser)).toMatchObject({ appearance: { sound: false, haptics: false } });
    expect((await change(browser, { theme: 'light', haptics: true })).status).toBe(204);
    expect((await change(browser, { fullName: ' Keza ', dataSaver: true })).status).toBe(204);
    expect((await change(browser, {})).status).toBe(204);
    expect(await session(browser)).toMatchObject({
      user: { id, fullName: 'Keza' },
      appearance: { theme: 'light', calmMode: false, dataSaver: true, haptics: true, sound: false },
    });
    expect(await actionsAbout(id)).toEqual(['auth.sign_in', 'user.changed_own_name']);
  });

  it('refuses anything else, such as a role or an email address', async () => {
    const browser = await signedIn((await addPerson('student')).email);
    for (const body of [{ roles: ['admin'] }, { email: 'a@example.test' }, { fullName: ' ' }]) {
      expect((await change(browser, body)).status).toBe(400);
    }
  });

  it('[FR-AUTH-009] signs out everywhere else, and nobody else', async () => {
    const { email } = await addPerson('student');
    const [here, there] = [await signedIn(email), await signedIn(email)];
    const stranger = await signedIn((await addPerson('student')).email);
    expect((await here.send('delete', '/sessions')).status).toBe(204);
    expect((await there.send('get', '/session')).status).toBe(401);
    expect((await here.send('get', '/session')).status).toBe(200);
    expect((await stranger.send('get', '/session')).status).toBe(200);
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

  it('are accepted without an origin only if the browser says that they come from here', async () => {
    const browser = await signedIn((await addPerson('student')).email);
    const logout = (headers: Record<string, string>) =>
      request(api.server).post('/api/v1/auth/logout').set('Cookie', browser.cookie).set(headers);
    const token = { 'X-CSRF-Token': browser.csrf };
    const here = { 'Sec-Fetch-Site': 'same-origin' };
    for (const site of ['cross-site', 'same-site', 'none']) {
      await logout({ ...token, 'Sec-Fetch-Site': site }).expect(403);
    }
    await logout({ ...token, ...here, Origin: 'https://evil.example' }).expect(403);
    await logout({ ...here, Origin: 'null' }).expect(403);
    const refused = await logout({ ...token, Origin: 'null' }).expect(403);
    expect((refused.body as { detail: string }).detail).toContain('Load the page again');
    const line = api.logs().find((one) => one['traceId'] === refused.get('X-Trace-Id'));
    expect(line).toMatchObject({ refusedFrom: { origin: 'null', site: 'none' } });
    await logout({ ...token, ...here, Origin: 'null' }).expect(204);
  });

  it('are accepted from another address of the studio, and only from there', async () => {
    const second = 'https://second.example';
    const other = await startTestApi({ realSessions: true, env: { OTHER_ORIGINS: second } });
    try {
      // The origin is checked first, so an unknown account is enough to tell the two apart.
      const login = (origin: string) =>
        request(other.server)
          .post('/api/v1/auth/login')
          .set('Origin', origin)
          .send({ email: 'nobody@example.test', password: PASSWORD });
      await login('https://evil.example').expect(403);
      await login(second).expect(401);
      await login(APP_ORIGIN).expect(401);
    } finally {
      await other.close();
    }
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

  it('uses a link once, also when it is opened four times at the same moment', async () => {
    const { id, email } = await addPerson('student');
    await ask(email);
    const token = await latestToken(id);
    const passwords = [1, 2, 3, 4].map((number) => `${NEW_PASSWORD} ${number}`);
    const answers = await Promise.all(passwords.map((password) => reset(token, password)));
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 404, 404, 404]);
  });

  it('sends five links an hour, however many copies of the API run, and keeps the last', async () => {
    const { id, email } = await addPerson('student');
    // Each API counts for itself, so this asks the database.
    const askDatabase = () =>
      run<{ sent: boolean }>(
        `SELECT auth_start_reset(gen_random_uuid(), $1, sha256(gen_random_uuid()::text::bytea)) IS NOT NULL AS sent`,
        [email],
      );
    const answers = [];
    for (let time = 0; time < 7; time++) answers.push((await askDatabase())[0]?.sent);
    expect(answers).toEqual([true, true, true, true, true, false, false]);
    const alive = `SELECT id FROM password_resets WHERE user_id = $1 AND used_at IS NULL`;
    expect(await run(alive, [id])).toHaveLength(1);
    expect((await ask(email)).status).toBe(204);
    expect(await emailsTo(id)).toEqual([]);
    await run(`UPDATE password_resets SET created_at = now() - interval '61 minutes'`);
    expect((await askDatabase())[0]?.sent).toBe(true);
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

  it('opens once, also when it is accepted four times at the same moment', async () => {
    const invited = await invite('four-times@example.test');
    const token = await linkFor((invited.body as { id: string }).id);
    const answers = await Promise.all(
      Array.from({ length: 4 }, () =>
        post('/auth/invitations/accept', { token, password: PASSWORD }),
      ),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 404, 404, 404]);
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

describe('[FR-AUTH-003] changing an email address', () => {
  const change = (browser: Browser, email: string, password = PASSWORD) =>
    browser.send('post', '/email/change', { email, password });
  const verify = (token: string) => new Browser().send('post', '/email/verify', { token });

  it('uses the new address only once its link is opened, and tells the old one', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    const wanted = `new-${email}`;
    await new Browser().send('post', '/password/forgot', { email });
    expect((await change(browser, wanted)).status).toBe(204);
    expect((await new Browser().signIn(wanted)).status).toBe(401);

    const [reset, sent] = await emailsTo(id);
    expect(sent).toMatchObject({ template: 'email_change', data: { to: wanted } });
    expect((await verify(tokenIn(sent?.data.link))).status).toBe(204);
    expect((await new Browser().signIn(wanted)).status).toBe(204);
    expect((await new Browser().signIn(email)).status).toBe(401);
    expect((await emailsTo(id)).at(-1)).toEqual({ template: 'email_changed', data: { to: email } });

    // Links sent earlier, to either address, are dead.
    expect((await verify(tokenIn(sent?.data.link))).status).toBe(404);
    const token = tokenIn(reset?.data.link);
    const late = await new Browser().send('post', '/password/reset', {
      token,
      password: NEW_PASSWORD,
    });
    expect(late.status).toBe(404);
  });

  it('[FR-AUTH-008] locks the account after five wrong passwords here too', async () => {
    const { id, email } = await addPerson('student');
    const browser = await signedIn(email);
    for (let time = 0; time < 5; time++) {
      expect((await change(browser, `new-${email}`, 'not my password')).status).toBe(400);
    }
    expect((await emailsTo(id)).map((sent) => sent.template)).toEqual(['account_locked']);
    expect((await actionsAbout(id)).slice(-2)).toEqual(['auth.password_failed', 'auth.locked']);
    const right = await browser.send('post', '/mfa/off', { password: PASSWORD });
    expect(right.status).toBe(429);
    expect((right.body as { detail: string }).detail).toContain('Too many wrong passwords');
    expect((await new Browser().signIn(email)).status).toBe(401);
  });

  it('needs the password, and says nothing about an address in use', async () => {
    const [mine, theirs] = [await addPerson('student'), await addPerson('student')];
    const browser = await signedIn(mine.email);
    expect((await change(browser, 'free@example.test', 'not the password')).status).toBe(400);
    expect((await change(browser, theirs.email)).status).toBe(204);
    expect(await emailsTo(mine.id)).toEqual([]);
  });

  it('refuses if someone else took the address meanwhile', async () => {
    const { id, email } = await addPerson('student');
    await change(await signedIn(email), 'wanted@example.test');
    const other = await addPerson('student');
    await run(`UPDATE users SET email = 'wanted@example.test' WHERE id = $1`, [other.id]);
    expect((await verify(tokenIn((await emailsTo(id))[0]?.data.link))).status).toBe(404);
    expect((await new Browser().signIn(email)).status).toBe(204);
  });
});

describe('[FR-ADM-003] managing people', () => {
  // A real administrator in the database, signed in through the header.
  const admin = '019b0000-0000-7000-8000-000000000003';
  beforeAll(async () => {
    adminApi = await startTestApi();
    await adminApi.database.admin.query(
      `INSERT INTO users (id, email, full_name, password_hash, status)
       VALUES ($1, 'admin@example.test', 'Jeanne', 'x', 'active')`,
      [admin],
    );
    await adminApi.database.admin.query(`INSERT INTO user_roles VALUES ($1, 'admin')`, [admin]);
  });
  afterAll(() => adminApi.close());

  const send = (method: 'get' | 'post' | 'patch', path: string, body?: object, role = 'admin') => {
    const call = request(adminApi.server)[method](`/api/v1/users${path}`);
    return call
      .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': TEST_CSRF, 'x-test-role': role })
      .send(body);
  };
  let added = 0;
  async function addUser(status = 'active', role = 'student'): Promise<string> {
    const id = newId();
    await adminApi.database.admin.query(
      `INSERT INTO users (id, email, full_name, password_hash, status) VALUES ($1, $2, 'Eric', $3, $4)`,
      [id, `user${++added}@example.test`, status === 'invited' ? null : 'x', status],
    );
    await adminApi.database.admin.query('INSERT INTO user_roles VALUES ($1, $2)', [id, role]);
    await adminApi.database.admin.query(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_secret, expires_at)
       VALUES ($1, $1, $2, 'x', now() + interval '1 day')`,
      [id, id],
    );
    return id;
  }
  const stateOf = async (id: string) =>
    (
      await adminApi.database.admin.query<object>(
        `SELECT status, ARRAY(SELECT role FROM user_roles WHERE user_id = u.id ORDER BY role) AS roles,
                (SELECT count(*)::int FROM sessions WHERE user_id = u.id AND revoked_at IS NULL) AS sessions
           FROM users u WHERE id = $1`,
        [id],
      )
    ).rows[0];

  it('lists everyone a page at a time', async () => {
    for (let i = 0; i < 4; i++) await addUser();
    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page = await send('get', `?limit=2${cursor && `&cursor=${cursor}`}`).expect(200);
      const body = page.body as { users: { id: string }[]; nextCursor: string | null };
      expect(body.users.length).toBeLessThanOrEqual(2);
      seen.push(...body.users.map((user) => user.id));
      cursor = body.nextCursor;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    const active = await send('get', '?status=invited').expect(200);
    expect(active.body).toEqual({ users: [], nextCursor: null });
  });

  it('changes roles, and ends sessions that began with the old ones', async () => {
    const id = await addUser();
    await send('patch', `/${id}`, { roles: ['reviewer', 'student'] }).expect(204);
    expect(await stateOf(id)).toEqual({
      status: 'active',
      roles: ['reviewer', 'student'],
      sessions: 0,
    });
    const { rows } = await adminApi.database.admin.query(
      `SELECT actor_id, action, detail FROM audit_log WHERE target_id = $1`,
      [id],
    );
    expect(rows).toEqual([
      {
        actor_id: admin,
        action: 'users.roles_changed',
        detail: { from: ['student'], to: ['reviewer', 'student'] },
      },
    ]);
  });

  it('turns an account off and on', async () => {
    const id = await addUser();
    await send('patch', `/${id}`, { active: false }).expect(204);
    expect(await stateOf(id)).toMatchObject({ status: 'deactivated', sessions: 0 });
    await send('patch', `/${id}`, { active: true }).expect(204);
    expect(await stateOf(id)).toMatchObject({ status: 'active' });

    const invited = await addUser('invited');
    await send('patch', `/${invited}`, { active: false }).expect(204);
    await send('patch', `/${invited}`, { active: true }).expect(204);
    expect(await stateOf(invited)).toMatchObject({ status: 'invited' });
  });

  it('never leaves the studio without an administrator', async () => {
    await send('patch', `/${admin}`, { active: false }).expect(403);
    await send('patch', `/${admin}`, { roles: ['student'] }).expect(403);
    await send('patch', `/${admin}`, { fullName: 'Jeanne Uwera' }).expect(204);

    // Removed by someone else a moment ago: the old session can no longer change anything.
    const id = await addUser();
    await adminApi.database.admin.query(`UPDATE users SET status = 'deactivated' WHERE id = $1`, [
      admin,
    ]);
    await send('patch', `/${id}`, { active: false }).expect(403);
    await adminApi.database.admin.query(`UPDATE users SET status = 'active' WHERE id = $1`, [
      admin,
    ]);
  });

  it('changes nothing at all if one part is refused', async () => {
    const id = await addUser();
    const response = await send('patch', `/${id}`, {
      roles: ['admin'],
      email: 'ADMIN@example.test',
    });
    expect(response.body).toMatchObject({ errors: [{ field: 'body.email' }] });
    expect(await stateOf(id)).toMatchObject({ roles: ['student'], sessions: 1 });
  });

  it('sends an invitation again, and only to someone who has not accepted', async () => {
    const response = await send('post', '', {
      email: 'late@example.test',
      fullName: 'Late',
      roles: ['student'],
    }).expect(201);
    const { id } = response.body as { id: string };
    await send('post', `/${id}/invitations`).expect(204);
    const [first, second] = (await emailsTo(id, adminApi)).map((sent) => tokenIn(sent.data.link));
    const find = (token: string | undefined) =>
      request(adminApi.server)
        .post('/api/v1/auth/invitations/find')
        .set('Origin', APP_ORIGIN)
        .send({ token });
    await find(first).expect(404);
    await find(second).expect(200);
    await send('post', `/${await addUser()}/invitations`).expect(404);
  });

  it('[FR-AUTH-002] gives links to hand over, which stop the earlier ones', async () => {
    interface Links {
      links: { userId: string; kind: string; link: string }[];
    }
    const find = (link: string | undefined) =>
      request(adminApi.server)
        .post('/api/v1/auth/invitations/find')
        .set('Origin', APP_ORIGIN)
        .send({ token: link?.split('#')[1] });
    const invited = await send('post', '', {
      email: 'by-hand@example.test',
      fullName: 'By Hand',
      roles: ['student'],
    }).expect(201);
    const { id } = invited.body as { id: string };
    const [emailed] = await emailsTo(id, adminApi);
    const answer = await send('post', '/links', { userId: id }).expect(201);
    const [given] = (answer.body as Links).links;
    expect(given).toMatchObject({ userId: id, kind: 'invitation' });
    await find(emailed?.data.link).expect(404);
    await find(given?.link).expect(200);

    const active = await addUser();
    const second = await send('post', '/links', { userId: active }).expect(201);
    const [reset] = (second.body as Links).links;
    expect(reset).toMatchObject({ kind: 'password' });
    expect(reset?.link).toContain('/new-password#');
    const { rows } = await adminApi.database.admin.query<{ detail: unknown }>(
      `SELECT detail FROM audit_log WHERE action = 'users.link_given' ORDER BY id`,
    );
    // Never the link itself.
    expect(rows.map(({ detail }) => detail)).toEqual([
      { kind: 'invitation' },
      { kind: 'password' },
    ]);

    await send('patch', `/${active}`, { active: false }).expect(204);
    await send('post', '/links', { userId: active }).expect(404);
  });

  it('is for administrators only', async () => {
    const id = await addUser();
    for (const role of ['student', 'reviewer', 'course_lead', 'funder']) {
      await send('get', '', undefined, role).expect(403);
      await send('patch', `/${id}`, { active: false }, role).expect(403);
      await send('post', `/${id}/invitations`, undefined, role).expect(403);
      await send('post', '/links', { userId: id }, role).expect(403);
    }
  });
});

it('the first administrator can be invited once, without an email', async () => {
  const fresh = await startTestApi({ realSessions: true });
  const database = new Database(fresh.database.appUrl, 1, pino({ level: 'silent' }));
  try {
    const people = new PeopleService({ database, box, appOrigin: APP_ORIGIN });
    const first = { email: 'first@example.test', fullName: 'First' };
    const link = await people.inviteFirstAdmin(first);
    expect(link).toMatch(/^http:\/\/localhost:3000\/invitation#[\w-]{43}$/);
    await request(fresh.server)
      .post('/api/v1/auth/invitations/accept')
      .set('Origin', APP_ORIGIN)
      .send({ token: tokenIn(link), password: PASSWORD })
      .expect(204);
    const { rows } = await fresh.database.admin.query('SELECT role FROM user_roles');
    expect(rows).toEqual([{ role: 'admin' }]);
    expect((await fresh.database.admin.query('SELECT id FROM email_outbox')).rows).toEqual([]);
    await expect(
      people.inviteFirstAdmin({ ...first, email: 'second@example.test' }),
    ).rejects.toThrow('already an administrator');
  } finally {
    await database.close();
    await fresh.close();
  }
});

it('the first administrator is emailed once, and again only if the invitation expires', async () => {
  const fresh = await startTestApi({ realSessions: true });
  const database = new Database(fresh.database.appUrl, 1, pino({ level: 'silent' }));
  try {
    const people = new PeopleService({ database, box, appOrigin: APP_ORIGIN });
    const first = { email: 'first@example.test', fullName: 'First' };
    const emails = async () =>
      (await fresh.database.admin.query('SELECT id FROM email_outbox')).rows.length;
    await people.ensureFirstAdmin(first);
    await people.ensureFirstAdmin(first);
    expect(await emails()).toBe(1);
    await fresh.database.admin.query('UPDATE invitations SET expires_at = now()');
    await people.ensureFirstAdmin(first);
    expect(await emails()).toBe(2);
    await fresh.database.admin.query(`UPDATE users SET status = 'active'`);
    await fresh.database.admin.query('UPDATE invitations SET expires_at = now()');
    await people.ensureFirstAdmin({ ...first, email: 'second@example.test' });
    expect(await emails()).toBe(2);
  } finally {
    await database.close();
    await fresh.close();
  }
});
