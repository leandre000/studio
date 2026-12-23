import type { Role, TrackContent } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AuthoredTracks,
  Completion,
  Track,
  Tracks,
  TrackVersion,
} from '../src/learning/learning.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

const LESSON = '019b0000-0000-7000-8000-000000000701';
const SECOND = '019b0000-0000-7000-8000-000000000702';
const QUESTION = '019b0000-0000-7000-8000-000000000703';
const FAR = '019b0000-0000-7000-8000-000000000704';
const OTHERS = ['student', 'funder'] as const;
const STAFF = ['reviewer', 'course_lead', 'admin'] as const;

const content: TrackContent = {
  title: 'Protecting student data',
  summary: 'What we keep, and who may open it',
  skills: ['data protection'],
  mandatory: true,
  lessons: [
    {
      id: LESSON,
      title: 'When a file goes astray',
      minutes: 5,
      body: 'It happens.',
      files: [],
      questions: [
        {
          id: QUESTION,
          question: 'What comes first?',
          options: ['Wait', 'Tell the data lead'],
          correct: 1,
          explanation: 'They know who must be told.',
        },
      ],
    },
    { id: SECOND, title: 'Exports', minutes: null, body: 'Ask first.', files: [], questions: [] },
  ],
};

let api: TestApi;
const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (role: Role, method: 'get' | 'post' | 'put' | 'delete', path: string) => {
  const agent = request(api.server);
  return agent[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};
const start = async (role: Role) =>
  ((await call(role, 'post', '/learning/tracks').expect(201)).body as { id: string }).id;
const version = async (role: Role, id: string) =>
  (await call(role, 'get', `/learning/versions/${id}`).expect(200)).body as TrackVersion;
const tracks = async (role: Role) =>
  ((await call(role, 'get', '/learning/tracks').expect(200)).body as Tracks).tracks;
/** Writes and publishes a track. The answer is its ID. */
async function publish(role: Role, change: Partial<TrackContent> = {}): Promise<string> {
  const id = await start(role);
  await call(role, 'put', `/learning/versions/${id}`)
    .send({ revision: 0, content: { ...content, ...change } })
    .expect(200);
  await call(role, 'post', `/learning/versions/${id}/publish`).send({ revision: 1 }).expect(204);
  return (await version(role, id)).trackId;
}

beforeAll(async () => {
  api = await startTestApi();
  for (const role of [...STAFF, ...OTHERS]) {
    await sql(`INSERT INTO users (id, email, full_name, status) VALUES ($1, $2, $3, 'active')`, [
      userIdFor(role),
      `${role}@example.test`,
      `The ${role}`,
    ]);
    await sql('INSERT INTO user_roles VALUES ($1, $2)', [userIdFor(role), role]);
  }
  // A reviewer that the course lead does not work with.
  await sql(
    `INSERT INTO users (id, email, full_name, status) VALUES ($1, 'far@example.test', 'Far', 'active')`,
    [FAR],
  );
  await sql(`INSERT INTO user_roles VALUES ($1, 'reviewer')`, [FAR]);
  await sql(`INSERT INTO cohorts (id, name, starts_on) VALUES ($1, 'A', now())`, [LESSON]);
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role)
     VALUES ($1, $3, 'reviewer'), ($2, $3, 'course_lead')`,
    [userIdFor('reviewer'), userIdFor('course_lead'), LESSON],
  );
});
afterAll(async () => {
  await api.close();
});

describe('the Learning Space (J21)', () => {
  let trackId: string;
  beforeAll(async () => {
    trackId = await publish('course_lead');
  });

  it('does not exist for students, funders and people who are not signed in [FR-SLS-001]', async () => {
    const paths: ['get' | 'post', string][] = [
      ['get', '/learning/tracks'],
      ['get', `/learning/tracks/${trackId}`],
      ['post', `/learning/tracks/${trackId}/lessons/${LESSON}/complete`],
      ['get', '/learning/completion'],
      ['get', '/learning/authoring'],
      ['post', '/learning/tracks'],
    ];
    for (const [method, path] of paths) {
      for (const role of OTHERS) await call(role, method, path).expect(404);
    }
    await request(api.server).get('/api/v1/learning/tracks').expect(401);
    for (const [method, path] of paths.slice(3)) await call('reviewer', method, path).expect(404);
  });

  it('shows the lessons, and does not give the answers away [FR-SLS-002][FR-SLS-005]', async () => {
    const answer = await call('reviewer', 'get', `/learning/tracks/${trackId}`).expect(200);
    expect(answer.text).not.toContain('They know who must be told');
    expect(JSON.stringify(answer.body)).not.toMatch(/"correct"/);
    const attempt = (chosen: number) =>
      call('reviewer', 'post', `/learning/tracks/${trackId}/questions/${QUESTION}/attempt`).send({
        chosen,
      });
    const explanation = 'They know who must be told.';
    expect((await attempt(0).expect(200)).body).toEqual({ chosen: 0, correct: false, explanation });
    expect((await attempt(1).expect(200)).body).toEqual({ chosen: 1, correct: true, explanation });
    await attempt(2).expect(404);
    const { lessons } = (await call('reviewer', 'get', `/learning/tracks/${trackId}`).expect(200))
      .body as Track;
    expect(lessons[0]?.questions[0]?.answer).toEqual({ chosen: 1, correct: true, explanation });
  });

  it('tells course leads and administrators who finished, and nothing else [FR-SLS-003][FR-SLS-008]', async () => {
    const optional = await publish('admin', {
      title: 'Optional',
      mandatory: false,
      lessons: content.lessons.slice(1).map((lesson) => ({ ...lesson, id: QUESTION })),
    });
    const completion = async (role: Role) =>
      (await call(role, 'get', '/learning/completion').expect(200)).body as Completion;
    const names = (all: Completion) => all.people.map(({ fullName }) => fullName);
    const finish = (track: string, lesson: string) =>
      call('reviewer', 'post', `/learning/tracks/${track}/lessons/${lesson}/complete`).expect(204);
    await finish(optional, QUESTION);
    await finish(trackId, LESSON);
    await finish(trackId, LESSON);
    const before = await completion('course_lead');
    expect(before.tracks).toEqual([{ id: trackId, title: 'Protecting student data' }]);
    expect(names(before)).toEqual(['The course_lead', 'The reviewer']);
    expect(before.people.every(({ done }) => done.length === 0)).toBe(true);
    await finish(trackId, SECOND);
    const after = await completion('course_lead');
    expect(after.people.find(({ fullName }) => fullName === 'The reviewer')?.done).toEqual([
      trackId,
    ]);
    expect(names(await completion('admin'))).toEqual([
      'Far',
      'The admin',
      'The course_lead',
      'The reviewer',
    ]);
    expect((await tracks('reviewer')).map(({ done, lessons }) => [done, lessons])).toEqual([
      [2, 2],
      [1, 1],
    ]);
    expect((await tracks('course_lead')).map(({ done }) => done)).toEqual([0, 0]);
    // The person alone gets a certificate, for lessons that are done, optional ones too.
    const certificate = (role: Role, track: string) =>
      call(role, 'get', `/learning/tracks/${track}/certificate`);
    for (const track of [trackId, optional]) {
      const { pdf } = (await certificate('reviewer', track).expect(200)).body as { pdf: string };
      expect(Buffer.from(pdf, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
      expect((await certificate('course_lead', track).expect(409)).text).toContain('Finish every');
    }
    await certificate('student', trackId).expect(404);
    expect(
      (await sql(`SELECT 1 FROM audit_log WHERE action = 'learning.completion_viewed'`)).rowCount,
    ).toBe(3);
    await call('admin', 'post', `/learning/tracks/${optional}/retire`).expect(204);
    expect(await tracks('reviewer')).toHaveLength(1);
  });

  it('[FR-SLS-007] [NFR-CMP-005] never reaches the numbers about reviewers', async () => {
    const numbers = async () => (await call('admin', 'get', '/analytics').expect(200)).text;
    const before = await numbers();
    await call('reviewer', 'post', `/learning/tracks/${trackId}/questions/${QUESTION}/attempt`)
      .send({ chosen: 0 })
      .expect(200);
    await call('reviewer', 'post', `/learning/tracks/${trackId}/lessons/${LESSON}/complete`);
    expect(await numbers()).toBe(before);
  });

  it('is written in versions, and what somebody finished stays finished [FR-SLS-004]', async () => {
    const draft = async () =>
      (
        (await call('course_lead', 'post', `/learning/tracks/${trackId}/draft`).expect(200))
          .body as {
          id: string;
        }
      ).id;
    const id = await draft();
    expect(await draft()).toBe(id);
    const { content: copy, revision, versionNo } = await version('course_lead', id);
    expect([copy, revision, versionNo]).toEqual([content, 0, 2]);
    const [first] = content.lessons;
    if (!first) throw new Error('No lesson');
    const save = (at: number, changed: Partial<TrackContent>) =>
      call('course_lead', 'put', `/learning/versions/${id}`).send({
        revision: at,
        content: { ...content, ...changed },
      });
    await save(0, { title: 'Newer', lessons: [{ ...first, title: '', body: ' ' }] }).expect(200);
    await save(0, { title: 'Older page' }).expect(409);
    const refused = await call('course_lead', 'post', `/learning/versions/${id}/publish`)
      .send({ revision: 1 })
      .expect(400);
    expect(refused.body).toMatchObject({
      errors: [{ message: 'Lesson 1 has no title' }, { message: 'Lesson 1 is empty' }],
    });
    expect((await tracks('reviewer'))[0]?.title).toBe('Protecting student data');
    await save(1, { title: 'Newer', lessons: [first] }).expect(200);
    await call('course_lead', 'post', `/learning/versions/${id}/publish`)
      .send({ revision: 2 })
      .expect(204);
    expect((await tracks('reviewer'))[0]).toMatchObject({ title: 'Newer', done: 1, lessons: 1 });
    await save(2, {}).expect(409);
  });

  it('is changed by the course lead who wrote it, and by administrators', async () => {
    const theirs = await start('admin');
    await call('course_lead', 'get', `/learning/versions/${theirs}`).expect(404);
    await call('course_lead', 'delete', `/learning/versions/${theirs}`).expect(404);
    const { trackId: adminTrack } = await version('admin', theirs);
    await call('course_lead', 'post', `/learning/tracks/${adminTrack}/draft`).expect(404);
    await call('course_lead', 'post', `/learning/tracks/${adminTrack}/retire`).expect(404);
    const list = async (role: Role) =>
      ((await call(role, 'get', '/learning/authoring').expect(200)).body as AuthoredTracks).tracks;
    expect((await list('course_lead')).map(({ id }) => id)).toEqual([trackId]);
    expect(await list('admin')).toHaveLength(3);
    await call('admin', 'delete', `/learning/versions/${theirs}`).expect(204);
    expect(await list('admin')).toHaveLength(2);
    expect((await sql('SELECT 1 FROM learning_tracks WHERE id = $1', [adminTrack])).rowCount).toBe(
      0,
    );
  });
});
