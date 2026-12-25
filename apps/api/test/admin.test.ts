import { runSeed } from '@studio/db/migrations';
import { DEFAULT_SETTINGS, type Role, type StudioSettings } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditPage } from '../src/audit-log/audit-log.controller.ts';
import { writeEmail } from '../src/email/templates.ts';
import type { SettingsAnswer, StorageAnswer } from '../src/settings/settings.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
const send = (
  method: 'get' | 'post' | 'put',
  path: string,
  body?: object,
  role: Role = 'admin',
) => {
  const call = request(api.server)[method](`/api/v1${path}`);
  return call
    .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': TEST_CSRF, 'x-test-role': role })
    .send(body);
};
const log = async (query = '') =>
  (await send('get', `/audit-log${query}`).expect(200)).body as AuditPage;
const run = (text: string, values: unknown[] = []) => api.database.admin.query(text, values);

const PERSON = '019b0000-0000-7000-8000-00000000c0de';

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  for (const role of ['reviewer', 'course_lead', 'admin'] as const) {
    await run(
      `INSERT INTO users (id, email, full_name, status) VALUES ($1, $2 || '@example.test', $2, 'active')`,
      [userIdFor(role), role],
    );
    await run('INSERT INTO user_roles VALUES ($1, $2)', [userIdFor(role), role]);
  }
});
afterAll(() => api.close());

describe('[FR-ADM-005] the audit log', () => {
  beforeAll(async () => {
    await run(
      `INSERT INTO audit_log (at, action, actor_id, target_type, target_id)
       VALUES ('2026-12-01T21:59:00Z', 'auth.signed_in', $1, 'session', gen_random_uuid()),
              ('2026-12-01T22:01:00Z', 'review.verified', $1, 'artifact', $2),
              ('2026-12-02T21:59:00Z', 'peer_review.opened', $1, 'artifact', gen_random_uuid())`,
      [userIdFor('reviewer'), PERSON],
    );
  });

  it('is only for administrators', async () => {
    for (const role of ['reviewer', 'course_lead', 'student', 'funder'] as const) {
      await send('get', '/audit-log', undefined, role).expect(403);
      await send('post', '/audit-log/export', {}, role).expect(403);
    }
  });

  it('shows a day in Rwanda, a kind of action, or everything about one ID', async () => {
    const actions = async (query: string) => (await log(query)).entries.map(({ action }) => action);
    expect(await actions('?day=2026-12-02')).toEqual(['peer_review.opened', 'review.verified']);
    expect(await actions('?day=2026-12-01')).toEqual(['auth.signed_in']);
    expect(await actions('?group=reviews')).toEqual(['peer_review.opened', 'review.verified']);
    expect(await actions('?about=C0DE')).toEqual(['review.verified']);
    expect(await actions(`?about=${PERSON}&group=sign_in`)).toEqual([]);
    await send('get', '/audit-log?about=%25').expect(400);
  });

  it('comes in pages, newest first', async () => {
    await run(
      `INSERT INTO audit_log (action, target_type) SELECT 'live.started', n::text FROM generate_series(1, 60) n`,
    );
    const first = await log('?group=live');
    expect(first.entries).toHaveLength(50);
    expect(first.entries[0]?.targetType).toBe('60');
    const second = await log(`?group=live&before=${first.next}`);
    expect(second.entries.map(({ targetType }) => targetType)).toEqual(
      Array.from({ length: 10 }, (_, index) => String(10 - index)),
    );
    expect(second.next).toBeNull();
  });

  it('remembers who took a copy', async () => {
    const copy = (await send('post', '/audit-log/export', { group: 'live' }).expect(200))
      .body as AuditPage;
    expect(copy.entries).toHaveLength(60);
    expect((await log('?group=administration')).entries).toMatchObject([
      { action: 'audit.exported', actorId: userIdFor('admin') },
    ]);
  });
});

describe('[FR-ADM-006] studio settings', () => {
  const read = async () => (await send('get', '/settings').expect(200)).body as SettingsAnswer;
  const save = (settings: StudioSettings) => send('put', '/settings', settings);

  it('are only for administrators', async () => {
    for (const role of ['reviewer', 'course_lead', 'student'] as const) {
      await send('get', '/settings', undefined, role).expect(403);
      await send('put', '/settings', DEFAULT_SETTINGS, role).expect(403);
    }
  });

  it('start as the documents say, and are saved with an entry in the audit log', async () => {
    expect((await read()).settings).toEqual(DEFAULT_SETTINGS);
    const changed: StudioSettings = {
      ...DEFAULT_SETTINGS,
      review: { targetHours: 48, warnPercent: 75, pauseWeekends: true },
      emails: { new_feedback: { subject: 'About {title}', text: 'Hello.\n\nRead {title}.' } },
    };
    await save(changed).expect(204);
    expect((await read()).settings).toEqual(changed);
    const { rows } = await run(
      `SELECT detail FROM audit_log WHERE action = 'settings.changed' AND actor_id = $1`,
      [userIdFor('admin')],
    );
    expect(rows).toEqual([
      {
        detail: {
          keys: ['sla.target_hours', 'sla.warn_percent', 'sla.pause_weekends', 'email.wording'],
        },
      },
    ]);
    const queue = await send('get', '/review/queue').expect(200);
    expect(queue.body).toMatchObject({ weekendsCount: false });
  });

  it('refuse what makes no sense, and say where', async () => {
    const problems = async (settings: StudioSettings) =>
      ((await save(settings).expect(400)).body as { errors: { field: string }[] }).errors.map(
        ({ field }) => field,
      );
    const { review, health, files } = DEFAULT_SETTINGS;
    expect(
      await problems({
        review: { ...review, targetHours: 0 },
        health: { ...health, quietDays: { talk: 10, atRisk: 5 } },
        files: { ...files, evidenceMb: 26 },
        emails: { invitation: { subject: 'Hello', text: 'Hello {title}' } },
      }),
    ).toEqual([
      'body.review.targetHours',
      'body.health.quietDays.atRisk',
      'body.files.evidenceMb',
      'body.emails.invitation.text',
    ]);
  });

  it('say how much room the files take, to administrators only', async () => {
    const answer = (await send('get', '/settings/storage').expect(200)).body as StorageAnswer;
    expect(answer).toMatchObject({ evidence: { files: 0, bytes: 0 }, teaching: { files: 0 } });
    expect(answer.databaseBytes).toBeGreaterThan(1_000_000);
    await send('get', '/settings/storage', undefined, 'course_lead').expect(403);
  });

  it('fall back to the usual when what is stored is broken', async () => {
    await run(`UPDATE settings SET value = '"soon"' WHERE key = 'sla.target_hours'`);
    expect((await read()).settings.review).toEqual({
      targetHours: 24,
      warnPercent: 75,
      pauseWeekends: true,
    });
  });

  it('change the words of an email, and nothing that could be used to trick somebody', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      emails: { new_feedback: { subject: 'On {title}', text: 'One\n\nTwo about {title}' } },
    };
    const about = { settings, appOrigin: APP_ORIGIN };
    const data = { title: '<b>$& map</b>', link: 'https://studio.example/x' };
    const { subject, text, html } = writeEmail('new_feedback', 'Aline', data, about);
    expect(subject).toBe('On <b>$& map</b>');
    expect(text).toContain('One\n\nTwo about <b>$& map</b>\n\nRead it:\nhttps://studio.example/x');
    expect(html).toContain('Two about &lt;b&gt;$&amp; map&lt;/b&gt;');
    expect(writeEmail('review_due', 'Jean', { ...data, others: 0 }, about).text).toContain(
      'within 24 hours',
    );
  });
});
