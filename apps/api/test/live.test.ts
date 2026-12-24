import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LiveChoices, LiveConsole, ScreenCode } from '../src/live/host.controller.ts';
import type { Answer, LiveList, LiveView } from '../src/live/live.controller.ts';
import type { OpenedScreen, Projection } from '../src/live/projection.controller.ts';
import type { WorkbookDetail } from '../src/workbook/workbook.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

const SLIDES = '019b0000-0000-7000-8000-000000000501';
const STUDENT = userIdFor('student');

let api: TestApi;
let session: string;
let exercise: string;

const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (
  role: Role | null,
  method: 'get' | 'post' | 'patch' | 'put' | 'delete',
  path: string,
  body?: object,
) => {
  const headers = {
    ...(role && { 'x-test-role': role }),
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  };
  const sent = request(api.server)[method](`/api/v1/live${path}`).set(headers);
  return body ? sent.send(body) : sent;
};
const read = async <T>(role: Role, path: string): Promise<T> =>
  (await call(role, 'get', path).expect(200)).body as T;
const host = (path: string, body?: object) =>
  call('reviewer', 'post', `/sessions/${session}${path}`, body);
const student = (path: string, body?: object) =>
  call('student', 'post', `/sessions/${session}${path}`, body);
const send = (contentMd: string) =>
  call('student', 'put', `/sessions/${session}/state`, { contentMd });
const show = (choice: object) => host('/screen', choice);
const consoleOf = () => read<LiveConsole>('reviewer', `/sessions/${session}/console`);
const mine = () => read<LiveView>('student', `/sessions/${session}`);
const screen = (token: string) => call(null, 'get', '/projection').set('x-projection-token', token);
const onScreen = async (token: string) => (await screen(token).expect(200)).body as Projection;
const openScreen = async () => {
  const { code } = (await host('/projection-token').expect(201)).body as ScreenCode;
  return (await call(null, 'post', '/projection', { code }).expect(200)).body as OpenedScreen;
};
const codeOf = (response: { body: unknown }) => (response.body as { code: string }).code;

beforeAll(async () => {
  api = await startTestApi({ env: { LIVE_ENABLED: 'true' } });
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of ['student', 'reviewer', 'course_lead', 'admin'] as const) {
    const id = userIdFor(role);
    await sql(`INSERT INTO users (id, email, full_name, status) VALUES ($1, $2, $3, 'active')`, [
      id,
      `${id}@example.test`,
      role === 'student' ? 'Diane Keza' : `The ${role}`,
    ]);
    await sql('INSERT INTO user_roles VALUES ($1, $2)', [id, role]);
  }
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT $1, $1, h.id, v.id
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [STUDENT],
  );
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) SELECT $1, id, 'reviewer' FROM cohorts`,
    [userIdFor('reviewer')],
  );
  await sql(
    `INSERT INTO teaching_resources
       (id, uploader_id, module_id, title, kind, file_name, file_type, size_bytes, storage_key,
        state, sha256)
     SELECT $1, $2, id, 'Sampling', 'slides', 's.pdf', 'pdf', 1, 's', 'ready', ''
       FROM modules WHERE title = 'In the field'`,
    [SLIDES, userIdFor('reviewer')],
  );
});
afterAll(() => api.close());

describe('[FR-LIV-002] planning a session', () => {
  it('is possible for the cohorts somebody looks after', async () => {
    expect((await read<LiveChoices>('course_lead', '/choices')).cohorts).toEqual([]);
    const [cohort] = (await read<LiveChoices>('reviewer', '/choices')).cohorts;
    const module = cohort?.modules.find(({ title }) => title === 'In the field');
    const plan = {
      title: 'Describe your plots',
      for: { cohortId: cohort?.id, moduleId: module?.id },
      startsAt: new Date().toISOString(),
      mode: 'learning',
      resourceIds: [SLIDES],
    };
    await call('course_lead', 'post', '/sessions', plan).expect(404);
    await call('student', 'post', '/sessions', plan).expect(403);
    await call('reviewer', 'post', '/sessions', { ...plan, resourceIds: [STUDENT] }).expect(404);
    const made = await call('reviewer', 'post', '/sessions', plan).expect(201);
    session = (made.body as { id: string }).id;
  });

  it('shows it to the students of the cohort and to nobody else', async () => {
    const { sessions } = await read<LiveList>('student', '/sessions');
    expect(sessions).toMatchObject([
      {
        id: session,
        status: 'scheduled',
        hostName: 'The reviewer',
        classOf: { moduleTitle: 'In the field' },
        canRun: false,
      },
    ]);
    expect((await read<LiveList>('course_lead', '/sessions')).sessions).toEqual([]);
    await call('course_lead', 'get', `/sessions/${session}/console`).expect(404);
    await call('course_lead', 'post', `/sessions/${session}/start`).expect(404);
    await call('admin', 'get', `/sessions/${session}/console`).expect(200);
  });

  it('lets nobody join before it starts', async () => {
    expect(codeOf(await student('/join').expect(409))).toBe('LIVE_NOT_ACTIVE');
    await host('/start').expect(204);
    await host('/start').expect(204);
    expect((await mine()).me).toBeNull();
    await student('/join').expect(204);
    await student('/join').expect(204);
    expect((await mine()).me).toEqual({
      number: 1,
      sharing: false,
      showsName: false,
      shown: false,
    });
    await call('reviewer', 'post', `/sessions/${session}/join`).expect(404);
  });
});

describe('[FR-LIV-006] an exercise', () => {
  it('is for the class once the host opens it', async () => {
    const made = await host('/exercises', {
      title: 'Plot description',
      prompt: 'Describe one plot in 150 words',
      resourceId: SLIDES,
      wordTarget: 150,
      minutes: 20,
    }).expect(201);
    exercise = (made.body as { id: string }).id;
    expect((await mine()).exercise).toBeNull();
    await call('student', 'post', `/exercises/${exercise}/answer`).expect(404);
    await call('reviewer', 'patch', `/exercises/${exercise}`, { open: true }).expect(204);
    expect((await mine()).exercise).toMatchObject({
      title: 'Plot description',
      file: { title: 'Sampling' },
      answer: null,
    });
  });

  it('is answered in a section of the student’s own workbook', async () => {
    const start = async () =>
      (await call('student', 'post', `/exercises/${exercise}/answer`).expect(200)).body as Answer;
    const [first, second] = await Promise.all([start(), start()]);
    expect(second).toEqual(first);
    const { workbookId, sectionId } = first;
    const workbook = request(api.server)
      .get(`/api/v1/workbooks/${workbookId}`)
      .set('x-test-role', 'student');
    const { sections } = (await workbook.expect(200)).body as WorkbookDetail;
    expect(sections.at(-1)).toMatchObject({ id: sectionId, title: 'Plot description' });
    expect((await consoleOf()).participants).toMatchObject([{ progress: 'not_started' }]);

    await request(api.server)
      .patch(`/api/v1/workbooks/${workbookId}/sections/${sectionId}`)
      .set({ 'x-test-role': 'student', 'x-csrf-token': TEST_CSRF, origin: APP_ORIGIN })
      .send({ revision: 0, contentMd: 'Ten plots of one hectare' })
      .expect(200);
    expect((await consoleOf()).exercises).toMatchObject([
      { counts: { not_started: 0, writing: 1, done: 0 } },
    ]);
    await call('student', 'put', `/exercises/${exercise}/done`, { done: true }).expect(204);
    expect((await consoleOf()).participants).toMatchObject([
      { fullName: 'Diane Keza', number: 1, here: true, sharing: false, progress: 'done' },
    ]);
  });
});

describe('[FR-LIV-003] [FR-LIV-005] the class screen', () => {
  it('[NFR-CMP-005] shows a student only after a yes, and without a name', async () => {
    const { token, sessionId } = await openScreen();
    expect(sessionId).toBe(session);
    const choice = { show: 'spotlight', userId: STUDENT };
    expect(codeOf(await show(choice).expect(403))).toBe('SHARE_NOT_CONSENTED');
    expect(codeOf(await send('Ten plots').expect(403))).toBe('SHARE_NOT_CONSENTED');
    await student('/share', { showName: false }).expect(204);
    // Sharing alone shows nothing.
    await send('Ten plots').expect(403);
    await show(choice).expect(204);
    expect((await mine()).me).toMatchObject({ sharing: true, shown: true });
    await send('Ten plots').expect(204);
    await send('Ten plots of **one hectare**').expect(204);

    const seen = await onScreen(token);
    expect(seen).toMatchObject({
      show: 'spotlight',
      spotlight: { number: 1, firstName: null, contentMd: 'Ten plots of **one hectare**' },
      exercise: { title: 'Plot description' },
    });
    expect(JSON.stringify(seen)).not.toMatch(/Diane|Keza|example\.test|019b0000/);
    expect(await read<Projection>('reviewer', `/sessions/${session}/projection`)).toEqual(seen);
    await call('course_lead', 'get', `/sessions/${session}/projection`).expect(404);
    await call('student', 'get', `/sessions/${session}/projection`).expect(403);
  });

  it('goes blank the moment the student stops', async () => {
    const { token } = await openScreen();
    await call('student', 'delete', `/sessions/${session}/share`).expect(204);
    expect(await onScreen(token)).toMatchObject({ show: 'blank', spotlight: null });
    await send('More').expect(403);
    expect((await sql('SELECT 1 FROM live_frames')).rowCount).toBe(0);
  });

  it('[FR-LIV-004] shows the first name when the student chose that', async () => {
    const { token } = await openScreen();
    await student('/share', { showName: true }).expect(204);
    await show({ show: 'spotlight', userId: STUDENT }).expect(204);
    expect((await onScreen(token)).spotlight).toMatchObject({
      firstName: 'Diane',
      contentMd: null,
    });
    await send('Again').expect(204);
    expect((await onScreen(token)).spotlight?.contentMd).toBe('Again');
    const logged = JSON.stringify(api.logs());
    expect(logged).not.toContain('Ten plots');
    expect(logged).not.toContain(token);
  });

  it('takes at most 64 KB', async () => {
    await send('é'.repeat(32 * 1024)).expect(204);
    await send('é'.repeat(32 * 1024 + 1)).expect(400);
  });

  it('[FR-LIV-007] shows slides, and students follow them in presentation mode', async () => {
    const { token } = await openScreen();
    await show({ show: 'slides', resourceId: STUDENT, page: 1 }).expect(404);
    await show({ show: 'slides', resourceId: SLIDES, page: 3 }).expect(204);
    expect(await onScreen(token)).toMatchObject({
      show: 'slides',
      slides: { id: SLIDES, page: 3 },
      spotlight: null,
      exercise: null,
    });
    expect((await mine()).slides).toBeNull();
    await host('/mode', { mode: 'presentation' }).expect(204);
    expect((await mine()).slides).toEqual({ id: SLIDES, title: 'Sampling', page: 3 });
    await show({ show: 'summary' }).expect(204);
    expect(await onScreen(token)).toMatchObject({
      show: 'summary',
      exercise: { counts: { not_started: 0, writing: 0, done: 1 } },
    });
  });
});

describe('[J19] [FR-LIV-012] a code for the class screen', () => {
  it('works once, however it is typed', async () => {
    const { code } = (await host('/projection-token').expect(201)).body as ScreenCode;
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const open = (typed: string) => call(null, 'post', '/projection', { code: typed });
    await open('AAAA-AAAA').expect(404);
    await open(code.toLowerCase().replace('-', ' ')).expect(200);
    await open(code).expect(404);
  });

  it('shows one screen and nothing else, until it is taken back', async () => {
    const { token } = await openScreen();
    await screen('').expect(404);
    await screen(`${token}x`).expect(404);
    await request(api.server)
      .get('/api/v1/live/sessions')
      .set('x-projection-token', token)
      .expect(401);
    const newest = (await consoleOf()).codes.at(-1);
    expect(newest?.opened).toBe(true);
    await call('course_lead', 'delete', `/projection-tokens/${newest?.id ?? ''}`).expect(404);
    await call('reviewer', 'delete', `/projection-tokens/${newest?.id ?? ''}`).expect(204);
    await screen(token).expect(404);
  });

  it('[FR-LIV-011] opens several screens, which all show the same', async () => {
    const hall = await openScreen();
    const annex = await openScreen();
    expect(hall.token).not.toBe(annex.token);
    await show({ show: 'summary' }).expect(204);
    for (const { token } of [hall, annex]) {
      expect((await onScreen(token)).show).toBe('summary');
    }
    const { codes } = await consoleOf();
    await call('reviewer', 'delete', `/projection-tokens/${codes.at(-1)?.id ?? ''}`).expect(204);
    await screen(annex.token).expect(404);
    await screen(hall.token).expect(200);
    await show({ show: 'blank' }).expect(204);
  });

  it('is of no use after ten minutes', async () => {
    const { id, code } = (await host('/projection-token').expect(201)).body as ScreenCode;
    await sql('UPDATE projection_tokens SET code_expires_at = now() WHERE id = $1', [id]);
    await call(null, 'post', '/projection', { code }).expect(404);
  });
});

describe('[FR-SLS-009] a session for staff', () => {
  const FILE = '019b0000-0000-7000-8000-000000000502';
  const plan = {
    title: 'Reviewing together',
    for: null,
    startsAt: new Date().toISOString(),
    mode: 'presentation',
  };
  let training: string;
  let task: string;
  const by = (role: Role, method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object) =>
    call(role, method, `/sessions/${training}${path}`, body);

  beforeAll(async () => {
    await sql(
      `WITH track AS (
         INSERT INTO learning_tracks (id, created_by) VALUES (gen_random_uuid(), $2) RETURNING id
       ), version AS (
         INSERT INTO learning_versions (id, track_id, version_no, status, content, published_at)
         SELECT gen_random_uuid(), id, 1, 'published', '{"title": "Reviewing well", "lessons": []}', now()
           FROM track
       )
       INSERT INTO teaching_resources
         (id, uploader_id, track_id, title, kind, file_name, file_type, size_bytes, storage_key,
          state, sha256)
       SELECT $1, $2, id, 'Good feedback', 'slides', 'g.pdf', 'pdf', 1, 'g', 'ready', '' FROM track`,
      [FILE, userIdFor('admin')],
    );
  });

  it('is planned by any member of staff, with files of the lessons for staff', async () => {
    const { staffFiles } = await read<LiveChoices>('reviewer', '/choices');
    expect(staffFiles).toMatchObject([
      { id: FILE, title: 'Good feedback', track: 'Reviewing well' },
    ]);
    await call('reviewer', 'post', '/sessions', { ...plan, resourceIds: [SLIDES] }).expect(404);
    await call('student', 'post', '/sessions', { ...plan, resourceIds: [] }).expect(403);
    const made = await call('reviewer', 'post', '/sessions', {
      ...plan,
      resourceIds: [FILE],
    }).expect(201);
    training = (made.body as { id: string }).id;
    const newTask = { title: 'Say it kindly', prompt: 'Try it on paper.', resourceId: null };
    const added = await by('reviewer', 'post', '/exercises', {
      ...newTask,
      wordTarget: null,
      minutes: null,
    }).expect(201);
    task = (added.body as { id: string }).id;
    await by('reviewer', 'post', '/start').expect(204);
  });

  it('is open to all staff and does not exist for students', async () => {
    const seen = await read<LiveList>('course_lead', '/sessions');
    expect(seen.sessions).toMatchObject([{ id: training, classOf: null, canRun: false }]);
    expect((await read<LiveList>('student', '/sessions')).sessions.map(({ id }) => id)).toEqual([
      session,
    ]);
    await by('student', 'get', '').expect(404);
    await by('student', 'post', '/join').expect(404);
    await by('course_lead', 'get', '/console').expect(404);
    await by('course_lead', 'post', '/end').expect(404);
    await by('course_lead', 'post', '/join').expect(204);
  });

  it('asks staff for no writing, only whether they are done', async () => {
    await call('reviewer', 'patch', `/exercises/${task}`, { open: true }).expect(204);
    await call('student', 'put', `/exercises/${task}/done`, { done: true }).expect(404);
    await call('course_lead', 'post', `/exercises/${task}/answer`).expect(403);
    await call('course_lead', 'put', `/exercises/${task}/done`, { done: true }).expect(204);
    await call('course_lead', 'put', `/exercises/${task}/done`, { done: true }).expect(204);
    const view = await read<LiveView>('course_lead', `/sessions/${training}`);
    expect(view.exercise).toMatchObject({ done: true, answer: null });
    expect(await read<LiveConsole>('reviewer', `/sessions/${training}/console`)).toMatchObject({
      session: { classOf: null, canRun: true },
      expected: null,
      participants: [{ fullName: 'The course_lead', progress: 'done' }],
      exercises: [{ counts: { done: 1 } }],
    });
  });

  it('shows slides and totals on the class screen, and never a person', async () => {
    const lead = userIdFor('course_lead');
    await by('course_lead', 'post', '/share', { showName: true }).expect(204);
    await by('reviewer', 'post', '/screen', { show: 'spotlight', userId: lead }).expect(403);
    await by('reviewer', 'post', '/screen', {
      show: 'slides',
      resourceId: FILE,
      page: 1,
    }).expect(204);
    expect(await read<Projection>('reviewer', `/sessions/${training}/projection`)).toMatchObject({
      show: 'slides',
      slides: { id: FILE },
    });
    await by('reviewer', 'post', '/end').expect(204);
    await sql('DELETE FROM exercise_responses WHERE exercise_id = $1', [task]);
    await sql('DELETE FROM exercises WHERE id = $1', [task]);
    await sql('DELETE FROM live_participants WHERE session_id = $1', [training]);
    await sql('DELETE FROM live_session_resources WHERE session_id = $1', [training]);
    await sql('DELETE FROM live_sessions WHERE id = $1', [training]);
  });
});

describe('[J19] losing access', () => {
  it('[J19] [NFR-SEC-009] follows a student who leaves the cohort', async () => {
    const { token } = await openScreen();
    await show({ show: 'spotlight', userId: STUDENT }).expect(204);
    await send('Still here').expect(204);
    const [other] = (
      await sql<{ id: string }>(
        `INSERT INTO cohorts (id, name, starts_on)
         VALUES (gen_random_uuid(), 'Other', '2027-01-11') RETURNING id`,
      )
    ).rows;
    const move = (cohort: string) =>
      sql(`UPDATE enrollments SET cohort_id = ${cohort} WHERE user_id = $1`, [STUDENT]);
    await move(`'${other?.id ?? ''}'`);
    await call('student', 'get', `/sessions/${session}`).expect(404);
    await student('/join').expect(404);
    await send('Again').expect(404);
    expect(await onScreen(token)).toMatchObject({ show: 'blank', spotlight: null });
    await move(`(SELECT cohort_id FROM live_sessions)`);
  });

  it('follows the end of the session', async () => {
    const { token } = await openScreen();
    await host('/end').expect(204);
    await host('/end').expect(204);
    await screen(token).expect(404);
    expect((await sql('SELECT 1 FROM live_frames')).rowCount).toBe(0);
    expect(codeOf(await student('/share', { showName: false }).expect(409))).toBe(
      'LIVE_NOT_ACTIVE',
    );
    await show({ show: 'summary' }).expect(409);
    await host('/projection-token').expect(409);
    await call('student', 'post', `/exercises/${exercise}/answer`).expect(200);
    // The record stays: who was here, and how far they got (FR-LIV-009).
    expect(await consoleOf()).toMatchObject({
      session: { status: 'ended' },
      codes: [],
      participants: [{ fullName: 'Diane Keza', here: false, sharing: false, progress: 'done' }],
    });
    const { rows } = await sql<{ action: string }>(
      `SELECT DISTINCT action FROM audit_log WHERE action LIKE 'live.%' ORDER BY action`,
    );
    expect(rows.map(({ action }) => action)).toEqual([
      'live.code_issued',
      'live.code_revoked',
      'live.ended',
      'live.spotlight',
      'live.started',
    ]);
  });
});

describe('turned off', () => {
  it('has no sessions, and refuses everything else', async () => {
    const off = await startTestApi();
    try {
      const get = (path: string) =>
        request(off.server).get(`/api/v1/live${path}`).set('x-test-role', 'reviewer');
      expect((await get('/sessions').expect(200)).body).toEqual({ sessions: [] });
      expect(codeOf(await get('/choices').expect(403))).toBe('FEATURE_DISABLED');
      expect(codeOf(await get('/projection').expect(403))).toBe('FEATURE_DISABLED');
    } finally {
      await off.close();
    }
  });
});
