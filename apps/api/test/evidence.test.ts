import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import type { AddressInfo } from 'node:net';
import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAllowed } from '../src/egress.ts';
import type {
  Artifact,
  ArtifactDetail,
  Coverage,
  EvidenceList,
  Upload,
} from '../src/evidence/evidence.controller.ts';
import { EICAR } from './eicar.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';
import { startLocalStorage, type LocalStorage } from './storage-server.ts';

let api: TestApi;
let storage: LocalStorage;
let scanner: Server;
let scannerAnswers = true;
let outcomeIds: string[];

const call = (
  method: 'get' | 'post' | 'patch' | 'put' | 'delete',
  path: string,
  role: Role = 'student',
) => {
  const agent = request(api.server);
  return agent[method](`/api/v1${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};
const sql = <T extends object = { id: string }>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);

/** Answers like ClamAV. */
const startScanner = async () => {
  scanner = createServer((socket) => {
    let sent = Buffer.alloc(0);
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      sent = Buffer.concat([sent, chunk]);
      if (!scannerAnswers) return socket.destroy();
      if (sent.toString().startsWith('zPING')) return socket.end('PONG\0');
      const done = sent.length >= 14 && sent.length >= 14 + sent.readUInt32BE(10) + 4;
      if (done) socket.end(sent.includes(EICAR) ? 'stream: Eicar FOUND\0' : 'stream: OK\0');
      return undefined;
    });
  }).listen(0);
  await once(scanner, 'listening');
  return `localhost:${(scanner.address() as AddressInfo).port}`;
};

const about = (name = 'counts.csv', size = 1) => ({
  title: 'Plot counts',
  description: '',
  capturedOn: '2026-11-18',
  outcomeIds: outcomeIds.slice(0, 1),
  keepLocation: false,
  file: { name, size },
});
const send = async (url: string, bytes: Buffer) =>
  (await fetch(url, { method: 'PUT', body: new Uint8Array(bytes) })).status;
const read = async (id: string, role: Role = 'student') =>
  (await call('get', `/artifacts/${id}`, role).expect(200)).body as ArtifactDetail;
const board = async () => (await call('get', '/artifacts').expect(200)).body as EvidenceList;

/** Sends a file and waits for its check. */
async function upload(
  name: string,
  content: string | Buffer,
  replaces?: string,
): Promise<Artifact> {
  const bytes = Buffer.from(content);
  const file = { name, size: bytes.length };
  const slot = replaces
    ? await call('put', `/artifacts/${replaces}`).send({ file }).expect(200)
    : await call('post', '/artifacts/upload-slot').send(about(name, bytes.length)).expect(200);
  const { id, url } = slot.body as Upload;
  expect(await send(url, bytes)).toBe(200);
  await call('post', `/artifacts/${id}/confirm`).expect(204);
  return vi.waitFor(async () => {
    const artifact = await read(id);
    const newest = artifact.versions[0];
    if (newest?.state === 'checking') throw new Error('Still checking');
    // What was sent is removed just after the answer is known.
    const isLeft = [...storage.files.keys()].some((key) => key.includes('/incoming/'));
    if (isLeft) throw new Error('The upload is still there');
    return artifact;
  });
}

beforeAll(async () => {
  storage = await startLocalStorage(APP_ORIGIN);
  api = await startTestApi({
    env: { ...storage.env, CLAMAV_HOST: await startScanner() },
    fetcher: fetchAllowed,
  });
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of ['student', 'reviewer', 'course_lead'] as const) {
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
  await sql(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) SELECT $1, id, 'reviewer' FROM cohorts`,
    [userIdFor('reviewer')],
  );
  const { rows } = await sql(
    `SELECT o.id FROM outcomes o JOIN modules m ON m.id = o.module_id
       JOIN course_versions v ON v.id = m.course_version_id JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202' ORDER BY o.code`,
  );
  outcomeIds = rows.map(({ id }) => id);
});
afterAll(async () => {
  await api.close();
  await storage.close();
  scanner.close();
});
beforeEach(async () => {
  scannerAnswers = true;
  for (const table of ['review_items', 'evidence_links', 'artifact_versions', 'artifacts']) {
    await sql(`DELETE FROM ${table}`);
  }
  storage.files.clear();
});

describe('[FR-EVD-001] uploading', () => {
  it('[FR-EVD-002] [FR-EVD-003] [FR-EVD-008] keeps the file, its outcome and its details', async () => {
    const artifact = await upload('counts.csv', 'plot,count\nB-01,14');
    expect(artifact).toMatchObject({
      courseCode: 'RES 202',
      title: 'Plot counts',
      capturedOn: '2026-11-18',
      status: 'draft',
      current: { versionNo: 1, fileName: 'counts.csv', state: 'ready' },
      next: null,
      preview: { kind: 'table', header: ['plot', 'count'], rows: [['B-01', '14']] },
      outcomes: [{ id: outcomeIds[0] }],
    });
    // Only the checked copy is left.
    expect([...storage.files.keys()]).toEqual([expect.stringMatching(/^\/uploads\/files\//)]);

    const link = await call('get', `/artifacts/${artifact.id}/download-url`).expect(200);
    const file = await fetch((link.body as { url: string }).url);
    expect(await file.text()).toBe('plot,count\nB-01,14');
    expect(file.headers.get('content-disposition')).toContain(
      "attachment; filename*=UTF-8''counts.csv",
    );
    expect(file.headers.get('content-type')).toBe('application/octet-stream');
  });

  it('[NFR-CMP-004] keeps no location unless the student wants it', async () => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of this test
    const photo = await readFile(new URL('files/field.jpg', import.meta.url));
    const artifact = await upload('field.jpg', photo);
    expect(artifact).toMatchObject({ hasLocation: false, preview: { kind: 'picture' } });
    const small = await fetch(artifact.pictureUrl ?? '');
    expect(small.headers.get('content-type')).toBe('image/webp');
    for (const { bytes } of storage.files.values()) expect(bytes.includes('TestCam')).toBe(false);
  });

  it('refuses other types, sizes and courses before anything is sent', async () => {
    const start = (body: object) => call('post', '/artifacts/upload-slot').send(body);
    await start(about('run.exe')).expect(422);
    await start(about('macros.xlsm')).expect(422);
    await start(about('big.csv', 25 * 1024 * 1024 + 1)).expect(400);
    await start({ ...about(), outcomeIds: [] }).expect(400);
    const { rows } = await sql(
      `SELECT o.id FROM outcomes o WHERE o.id <> ALL ($1::uuid[]) LIMIT 1`,
      [outcomeIds],
    );
    await start({ ...about(), outcomeIds: [rows[0]?.id] }).expect(404);
    await call('post', '/artifacts/upload-slot', 'reviewer').send(about()).expect(403);
    expect((await board()).artifacts).toEqual([]);
  });

  it('[NFR-SEC-008] gives a link for that file only', async () => {
    const slot = await call('post', '/artifacts/upload-slot').send(about('a.csv', 3)).expect(200);
    const { url } = slot.body as Upload;
    expect(await send(url, Buffer.from('a longer file'))).toBe(403);
    expect(await send(url.replace('incoming', 'files'), Buffer.from('a,b'))).toBe(403);
    expect((await fetch(url)).status).toBe(403);
    expect(await send(url, Buffer.from('a,b'))).toBe(200);
  });
});

describe('[FR-EVD-005] checking', () => {
  it('sets aside malware and files that are not what they say', async () => {
    const infected = await upload('a.txt', EICAR);
    expect(infected).toMatchObject({
      status: 'quarantined',
      current: { state: 'rejected', rejectedReason: 'malware' },
    });
    const fake = await upload('a.pdf', 'MZ not a document');
    expect(fake.current.rejectedReason).toBe('wrong_content');
    expect(storage.files.size).toBe(0);
    await call('get', `/artifacts/${infected.id}`, 'reviewer').expect(404);
    await call('get', `/artifacts/${infected.id}/download-url`).expect(404);
  });

  it('refuses a file that never arrived', async () => {
    const slot = await call('post', '/artifacts/upload-slot').send(about()).expect(200);
    const { id } = slot.body as Upload;
    await call('get', `/artifacts/${id}`, 'reviewer').expect(404);
    await call('post', `/artifacts/${id}/confirm`).expect(204);
    await vi.waitFor(async () => {
      expect((await read(id)).current.rejectedReason).toBe('missing');
    });
  });

  it('[NFR-SCL-002] waits for the scanner, and lets nothing pass without it', async () => {
    const slot = await call('post', '/artifacts/upload-slot').send(about('a.csv', 3)).expect(200);
    const { id, url } = slot.body as Upload;
    await send(url, Buffer.from('a,b'));
    scannerAnswers = false;
    await call('post', `/artifacts/${id}/confirm`).expect(204);
    await vi.waitFor(async () => {
      const { rows } = await sql<{ waits: boolean }>(
        `SELECT next_check_at < now() + interval '20 seconds' AND check_attempts = 1 AS waits
           FROM artifact_versions`,
      );
      expect(rows).toEqual([{ waits: true }]);
    });
    expect((await read(id)).current.state).toBe('checking');
    await call('post', '/artifacts/upload-slot').send(about()).expect(403);

    scannerAnswers = true;
    await sql('UPDATE artifact_versions SET next_check_at = now()');
    // Looking at the board is enough to go on.
    await vi.waitFor(async () => {
      expect((await board()).artifacts[0]?.current.state).toBe('ready');
    });
    const { rows } = await sql('SELECT id FROM artifact_versions WHERE scanned_at IS NOT NULL');
    expect(rows).toHaveLength(1);
  });

  // One server each, since a slow computer needs more than a second to start one.
  it.each([
    ['nothing without a storage', () => ({}), { uploadsOpen: false }],
    ['nothing without a scanner', () => storage.env, { uploadsOpen: false }],
    [
      'everything where it is only test data',
      () => ({ ...storage.env, TEST_DATA_ONLY: 'true' }),
      { uploadsOpen: true, scanning: 'test_data' },
    ],
    [
      'safe files, if that is what the studio is set to',
      () => ({ ...storage.env, SAFE_FILES_ONLY: 'true' }),
      { uploadsOpen: true, scanning: 'safe_files' },
    ],
  ])('takes %s', async (_, env, expected) => {
    const other = await startTestApi({ env: env() });
    const answer = await request(other.server)
      .get('/api/v1/artifacts')
      .set('x-test-role', 'student')
      .expect(200);
    await other.close();
    expect(answer.body as EvidenceList).toMatchObject(expected);
  });

  it('stops at the limits for one student and for the studio', async () => {
    const limit = (key: string, value: number) =>
      sql(
        `INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
        [key, JSON.stringify(value)],
      );
    const start = async (size: number) =>
      (await call('post', '/artifacts/upload-slot').send(about('a.csv', size))).body as {
        detail?: string;
      };
    const megabyte = 1024 * 1024;
    try {
      await limit('files.max_mb_student', 1);
      expect(await start(megabyte)).not.toHaveProperty('detail');
      expect((await start(1)).detail).toContain('up to 1 MB');
      await limit('files.max_mb_student', 1000);
      await limit('files.max_mb_studio', 100);
      await sql('UPDATE artifact_versions SET size_bytes = $1', [100 * megabyte]);
      expect((await start(1)).detail).toContain('no room');
      // What was refused, or is gone, takes no room.
      await sql(`UPDATE artifact_versions SET state = 'rejected', rejected_reason = 'missing'`);
      expect(await start(1)).not.toHaveProperty('detail');
    } finally {
      await sql(`DELETE FROM settings WHERE key LIKE 'files.%'`);
    }
  });

  it('takes no ZIP files from students while files are not scanned', async () => {
    const other = await startTestApi({ env: { ...storage.env, SAFE_FILES_ONLY: 'true' } });
    const start = (name: string) =>
      request(other.server)
        .post('/api/v1/artifacts/upload-slot')
        .set({ 'x-test-role': 'student', 'x-csrf-token': TEST_CSRF, origin: APP_ORIGIN })
        .send({ ...about(), file: { name, size: 10 } });
    const refused = await start('photos.zip');
    expect(refused.body).toMatchObject({ code: 'FILE_REJECTED' });
    // These get past the types. The course is not in this database.
    for (const name of ['counts.csv', 'notes.pdf', 'report.docx']) {
      const taken = await start(name);
      expect((taken.body as { code?: string }).code).not.toBe('FILE_REJECTED');
    }
    await other.close();
  });
});

describe('[J27] [FR-EVD-009] [FR-EVD-010] replacing', () => {
  const verify = (id: string) =>
    sql(`UPDATE artifacts SET status = 'verified', verified_version = 1 WHERE id = $1`, [id]);

  it('keeps the versions before it, also after they were verified', async () => {
    const { id } = await upload('counts.csv', 'plot\nold');
    await verify(id);
    const after = await upload('counts-2.csv', 'plot\nnew', id);
    expect(after).toMatchObject({ status: 'draft', verifiedVersion: 1, current: { versionNo: 2 } });
    const old = await call('get', `/artifacts/${id}/download-url?version=1`).expect(200);
    expect(await (await fetch((old.body as { url: string }).url)).text()).toBe('plot\nold');
  });

  it('[FR-REV-001] puts the newer file in front of the reviewer', async () => {
    const { id } = await upload('counts.csv', 'plot\nold');
    await call('post', `/artifacts/${id}/submit`).send({ note: '' }).expect(204);
    const after = await upload('counts-2.csv', 'plot\nnew', id);
    expect(after).toMatchObject({ status: 'under_review', current: { versionNo: 2 } });
    const { rows } = await sql('SELECT version_no FROM review_items WHERE artifact_id = $1', [id]);
    expect(rows).toEqual([{ version_no: 2 }]);
  });

  it('changes nothing when the new file is refused', async () => {
    const { id } = await upload('counts.csv', 'plot\nold');
    await verify(id);
    expect(await upload('counts.csv', 'a\u0000b', id)).toMatchObject({
      status: 'verified',
      current: { versionNo: 1 },
      next: { versionNo: 2, rejectedReason: 'wrong_content' },
    });
  });

  it('locks what was verified', async () => {
    const { id } = await upload('counts.csv', 'plot\nold');
    await verify(id);
    await call('delete', `/artifacts/${id}`).expect(409);
    const { file: _file, keepLocation: _keep, ...details } = about();
    const change = (outcomes: string[]) =>
      call('patch', `/artifacts/${id}`).send({ ...details, outcomeIds: outcomes });
    await change(outcomeIds.slice(1, 2)).expect(409);
    await change(outcomeIds.slice(0, 2)).expect(204);
  });
});

describe('the board', () => {
  it('[FR-EVD-006] shows which outcomes have evidence', async () => {
    const states = async () => {
      const answer = await call('get', '/outcomes/coverage?course=RES%20202').expect(200);
      return (answer.body as Coverage).outcomes.map(({ state }) => state);
    };
    expect(new Set(await states())).toEqual(new Set(['empty']));
    const { id } = await upload('counts.csv', 'plot\nB-01');
    expect((await states()).slice(0, 2)).toEqual(['has_evidence', 'empty']);
    await sql(`UPDATE artifacts SET verified_version = 1 WHERE id = $1`, [id]);
    expect((await states())[0]).toBe('verified');
    await call('get', '/outcomes/coverage?course=RES%20101').expect(404);
  });

  it('is for the student and the staff of the cohort', async () => {
    const { id } = await upload('counts.csv', 'plot\nB-01');
    expect((await read(id, 'reviewer')).mine).toBe(false);
    await call('get', `/artifacts/${id}/download-url`, 'reviewer').expect(200);
    for (const role of ['course_lead', 'funder'] as const) {
      await call('get', `/artifacts/${id}`, role).expect(404);
      await call('get', `/artifacts/${id}/download-url`, role).expect(404);
    }
    await call('delete', `/artifacts/${id}`, 'reviewer').expect(403);
  });

  it('forgets what the student removes', async () => {
    const { id } = await upload('counts.csv', 'plot\nB-01');
    await call('delete', `/artifacts/${id}`).expect(204);
    expect((await board()).artifacts).toEqual([]);
    await call('get', `/artifacts/${id}`).expect(404);
    await call('get', `/artifacts/${id}`, 'reviewer').expect(404);
  });
});
