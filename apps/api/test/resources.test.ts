import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { fetchAllowed } from '../src/egress.ts';
import type { ResourceList, ResourceSlot } from '../src/resources/resources.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';
import { startLocalStorage, type LocalStorage } from './storage-server.ts';
import { zipOf } from './zip.ts';

const PDF = Buffer.from('%PDF-1.4\n');
const PPTX = zipOf({ '[Content_Types].xml': '', 'ppt/presentation.xml': '' });

let api: TestApi;
let storage: LocalStorage;
let moduleId: string;

const call = (method: 'get' | 'post' | 'delete', path: string, role: Role) => {
  const agent = request(api.server);
  return agent[method](`/api/v1/resources${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};
const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const about = (name: string, size: number) => ({
  title: 'Quadrats, step by step',
  kind: 'slides',
  moduleId,
  file: { name, size },
});
const list = async (role: Role, query = '') =>
  ((await call('get', query, role).expect(200)).body as ResourceList).resources;

async function upload(name: string, bytes: Buffer, role: Role = 'reviewer'): Promise<string> {
  const answer = await call('post', '/upload-slot', role)
    .send(about(name, bytes.length))
    .expect(200);
  const { id, url } = answer.body as ResourceSlot;
  expect((await fetch(url, { method: 'PUT', body: new Uint8Array(bytes) })).status).toBe(200);
  await call('post', `/${id}/confirm`, role).expect(204);
  await vi.waitFor(async () => {
    const [found] = (await list(role)).filter((one) => one.id === id);
    if (!found || found.state === 'checking') throw new Error('Still checking');
  });
  return id;
}

beforeAll(async () => {
  storage = await startLocalStorage(APP_ORIGIN);
  api = await startTestApi({
    env: { ...storage.env, TEST_DATA_ONLY: 'true' },
    fetcher: fetchAllowed,
  });
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of ['student', 'reviewer', 'course_lead', 'admin', 'funder'] as const) {
    await sql(`INSERT INTO users (id, email, full_name) VALUES ($1, $2, $3)`, [
      userIdFor(role),
      `${role}@example.test`,
      role,
    ]);
  }
  await sql(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), $1, h.id, v.id
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [userIdFor('student')],
  );
  const { rows } = await sql<{ id: string }>(`SELECT id FROM modules WHERE title = 'In the field'`);
  moduleId = rows[0]?.id ?? '';
});
afterAll(async () => {
  await api.close();
  await storage.close();
});
beforeEach(async () => {
  await sql('DELETE FROM teaching_resources');
});

it('[FR-EVD-012] staff add a file to a module, and its students can read it', async () => {
  const id = await upload('Quadrats.pdf', PDF);
  const [seen] = await list('student');
  expect(seen).toMatchObject({
    id,
    title: 'Quadrats, step by step',
    kind: 'slides',
    fileType: 'pdf',
    state: 'ready',
    courseCode: 'RES 202',
    moduleId,
    canRemove: false,
  });
  expect(await list('student', `?moduleId=${moduleId}`)).toHaveLength(1);
  expect(await list('student', `?moduleId=${userIdFor('student')}`)).toEqual([]);
  expect(await list('funder')).toEqual([]);

  const link = await call('get', `/${id}/download-url`, 'student').expect(200);
  const saved = await fetch((link.body as { url: string }).url);
  expect(saved.headers.get('content-disposition')).toContain('attachment');
  const toShow = await call('get', `/${id}/download-url?show=true`, 'student').expect(200);
  const shown = await fetch((toShow.body as { url: string }).url);
  expect(shown.headers.get('content-disposition')).toBe('inline');
  expect(shown.headers.get('content-type')).toBe('application/pdf');
  await call('get', `/${id}/download-url`, 'funder').expect(404);
});

it('[FR-EVD-013] opens only PDF files on a page', async () => {
  const id = await upload('slides.pptx', PPTX);
  await call('get', `/${id}/download-url`, 'student').expect(200);
  await call('get', `/${id}/download-url?show=true`, 'student').expect(404);
});

it('[FR-EVD-005] shows a refused file to the person who added it only', async () => {
  await upload('not-really.pdf', Buffer.from('<html>'));
  expect(await list('reviewer')).toMatchObject([
    { state: 'rejected', rejectedReason: 'wrong_content', canRemove: true },
  ]);
  for (const role of ['student', 'course_lead', 'admin'] as const) {
    expect(await list(role), role).toEqual([]);
  }
});

it('[FR-EVD-012] takes files up to the size that is set, of accepted types', async () => {
  const start = (name: string, size: number, role: Role = 'reviewer') =>
    call('post', '/upload-slot', role).send(about(name, size));
  await start('large.pdf', 50 * 1024 * 1024).expect(200);
  await start('larger.pdf', 50 * 1024 * 1024 + 1).expect(400);
  await start('macros.pptm', 1).expect(422);
  await start('a.pdf', 1, 'student').expect(403);
  await sql(`UPDATE settings SET value = '10' WHERE key = 'resources.max_mb_staff'`);
  await start('large.pdf', 11 * 1024 * 1024).expect(422);
  await sql(`UPDATE settings SET value = '50' WHERE key = 'resources.max_mb_staff'`);
  await call('post', '/upload-slot', 'reviewer')
    .send({ ...about('a.pdf', 1), moduleId: userIdFor('student') })
    .expect(404);
});

it('can be taken away by the person who added it, and by an administrator', async () => {
  const first = await upload('a.pdf', PDF);
  const second = await upload('b.pdf', PDF);
  await call('delete', `/${first}`, 'student').expect(403);
  await call('delete', `/${first}`, 'course_lead').expect(404);
  await call('delete', `/${first}`, 'reviewer').expect(204);
  await call('delete', `/${second}`, 'admin').expect(204);
  await call('delete', `/${second}`, 'admin').expect(404);
  expect(await list('student')).toEqual([]);
  await call('get', `/${first}/download-url`, 'student').expect(404);
  const { rows } = await sql(`SELECT target_id FROM audit_log WHERE action = 'resource.removed'`);
  expect(rows).toEqual([{ target_id: first }, { target_id: second }]);
});

it('[FR-SLS-002] files for a staff track stay with staff, and are added by who writes it', async () => {
  const track = '019b0000-0000-7000-8000-0000000b0001';
  const slot = (role: Role) =>
    call('post', '/upload-slot', role).send({
      title: 'Who may see what',
      kind: 'handout',
      trackId: track,
      file: { name: 'roles.pdf', size: PDF.length },
    });
  await slot('reviewer').expect(404);
  const { id, url } = (await slot('admin').expect(200)).body as ResourceSlot;
  await fetch(url, { method: 'PUT', body: new Uint8Array(PDF) });
  await call('post', `/${id}/confirm`, 'admin').expect(204);
  await vi.waitFor(() => call('get', `/${id}/download-url`, 'reviewer').expect(200));
  await call('get', `/${id}/download-url`, 'student').expect(404);
  expect(await list('admin')).toEqual([]);
  await call('post', '/upload-slot', 'admin')
    .send({ ...about('both.pdf', 5), trackId: track })
    .expect(400);
});
