import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Saved, Version, WorkbookDetail } from '../src/workbook/workbook.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
let moduleId: string;
let workbook: WorkbookDetail;

const call = (method: 'get' | 'post' | 'patch', path: string, role: Role = 'student') => {
  const agent = request(api.server);
  return agent[method](`/api/v1/workbooks${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};

const sectionPath = () => `/${workbook.id}/sections/${workbook.sections[0]?.id ?? ''}`;
const save = (revision: number, contentMd: string) =>
  call('patch', sectionPath()).send({ revision, contentMd });
const read = async (role: Role = 'student') =>
  (await call('get', `/${workbook.id}`, role).expect(200)).body as WorkbookDetail;
const versions = async () =>
  ((await call('get', `${sectionPath()}/versions`).expect(200)).body as { versions: Version[] })
    .versions;
const sql = (text: string, values: unknown[] = []) =>
  api.database.admin.query<{ id: string }>(text, values);
const idIn = (response: { body: unknown }) => (response.body as { id: string }).id;

const sources = (method: 'get' | 'post' | 'put' | 'delete', path = '', role: Role = 'student') => {
  const agent = request(api.server);
  return agent[method](`/api/v1/sources${path}`).set({
    'x-test-role': role,
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};

beforeAll(async () => {
  api = await startTestApi();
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
  const { rows } = await sql(`SELECT id FROM modules WHERE title = 'In the field'`);
  moduleId = rows[0]?.id ?? '';
});
afterAll(() => api.close());

beforeEach(async () => {
  await sql('DELETE FROM workbooks');
  const id = idIn(await call('post', '').send({ moduleId }).expect(200));
  workbook = (await call('get', `/${id}`).expect(200)).body as WorkbookDetail;
});

describe('opening a workbook', () => {
  it('[FR-WBK-006] makes one with the sections of the module, once', async () => {
    expect(workbook).toMatchObject({
      title: 'In the field',
      courseCode: 'RES 202',
      wordTarget: 4000,
      wordCount: 0,
      mine: true,
    });
    expect(workbook.sections.map(({ title }) => title)).toEqual([
      'Introduction',
      'Methodology',
      'Findings',
    ]);
    const again = await call('post', '').send({ moduleId }).expect(200);
    expect(again.body).toEqual({ id: workbook.id });
    const answer = await call('get', '').expect(200);
    expect((answer.body as { workbooks: unknown[] }).workbooks).toHaveLength(1);
  });

  it('is only for a course the student has joined', async () => {
    const { rows } = await sql(`SELECT id FROM modules WHERE title = 'Finding a question'`);
    await call('post', '').send({ moduleId: rows[0]?.id }).expect(404);
    await call('post', '', 'reviewer').send({ moduleId }).expect(403);
  });

  it('[FR-WBK-009] lets staff of the cohort read it, and nobody else', async () => {
    expect((await read('reviewer')).mine).toBe(false);
    await call('get', `/${workbook.id}`, 'course_lead').expect(404);
    await call('get', `/${workbook.id}`, 'funder').expect(404);
    await call('patch', sectionPath(), 'reviewer').send({ revision: 0 }).expect(403);
  });
});

describe('[FR-WBK-002] saving', () => {
  it('[FR-WBK-004] [FR-WBK-012] keeps the text, a safe copy and the word count', async () => {
    const answer = await save(0, '## Plots\n\nTen quadrats<script>alert(1)</script>').expect(200);
    expect(answer.body).toMatchObject({ revision: 1, wordCount: 3, maturity: 'outline' });
    const [section] = (await read()).sections;
    expect(section?.contentMd).toContain('## Plots');
    const { rows } = await api.database.admin.query<{ html: string }>(
      'SELECT content_html_clean AS html FROM workbook_sections WHERE id = $1',
      [section?.id],
    );
    expect(rows[0]?.html).toBe('<h2>Plots</h2>\n<p>Ten quadrats</p>\n');
    expect((await read()).wordCount).toBe(3);
  });

  it('[NFR-REL-004] keeps text with a character that the database cannot hold', async () => {
    await save(0, 'Ten\0 quadrats').expect(200);
    expect((await read()).sections[0]?.contentMd).toBe('Ten quadrats');
  });

  it('[NFR-REL-004] refuses a save based on old text, and changes nothing', async () => {
    await save(0, 'From the laptop').expect(200);
    const refused = await save(0, 'From the phone').expect(409);
    expect(refused.body).toMatchObject({ code: 'CONFLICT_REVISION' });
    expect((await read()).sections[0]?.contentMd).toBe('From the laptop');
  });

  it('accepts only one of two saves made at the same time', async () => {
    const answers = await Promise.all([save(0, 'one'), save(0, 'two')]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('[FR-WBK-006] changes how far along a section is, without touching the text', async () => {
    await save(0, 'Some words').expect(200);
    const answer = await call('patch', sectionPath())
      .send({ revision: 1, maturity: 'revising' })
      .expect(200);
    expect(answer.body).toMatchObject({ revision: 2, wordCount: 2, maturity: 'revising' });
    await call('patch', sectionPath()).send({ revision: 2, maturity: 'done' }).expect(400);
  });

  it('refuses a section that belongs to another workbook', async () => {
    const path = `/${userIdFor('student')}/sections/${workbook.sections[0]?.id ?? ''}`;
    await call('patch', path).send({ revision: 0, contentMd: 'x' }).expect(404);
  });
});

describe('[FR-WBK-003] earlier versions', () => {
  it('are kept at the first save, and then every tenth or every two minutes', async () => {
    for (let revision = 0; revision < 12; revision++) {
      await save(revision, `Draft ${revision}`).expect(200);
    }
    expect((await versions()).map(({ revision }) => revision)).toEqual([11, 1]);
    await sql(`UPDATE workbook_versions SET created_at = created_at - interval '3 minutes'`);
    await save(12, 'Later').expect(200);
    expect((await versions()).map(({ revision }) => revision)).toEqual([13, 11, 1]);
  });

  it('can be read and restored, and keep what they replace', async () => {
    await save(0, 'First **words**').expect(200);
    await save(1, 'Second words').expect(200);
    const [first] = await versions();
    const path = `${sectionPath()}/versions/${first?.id ?? ''}`;
    expect((await call('get', path).expect(200)).body).toMatchObject({
      contentMd: 'First **words**',
    });
    await call('post', `${path}/restore`).send({ revision: 1 }).expect(409);
    const restored = await call('post', `${path}/restore`).send({ revision: 2 }).expect(200);
    expect((restored.body as Saved).revision).toBe(3);
    expect((await read()).sections[0]?.contentMd).toBe('First **words**');
    expect((await versions()).map(({ revision }) => revision)).toEqual([3, 2, 1]);
  });

  it('[NFR-REL-004] keep both texts when a conflict is settled', async () => {
    await save(0, 'Start').expect(200);
    await save(1, 'From the laptop').expect(200);
    await call('patch', sectionPath())
      .send({ revision: 2, contentMd: 'From the phone', keepBoth: true })
      .expect(200);
    expect((await versions()).map(({ revision }) => revision)).toEqual([3, 2, 1]);
  });

  it('are thinned to one a day after 30 days, except those that were submitted', async () => {
    await save(0, 'Start').expect(200);
    await sql(
      `INSERT INTO workbook_versions
         (id, section_id, revision, content_md, word_count, saved_by, retained_reason, created_at)
       SELECT gen_random_uuid(), $1, -n, '', 0, $2, CASE WHEN n = 4 THEN 'submitted' END,
              date_trunc('day', now(), 'Africa/Kigali') - interval '40 days' + interval '20 hours'
                - n * interval '1 hour'
         FROM generate_series(1, 4) AS n`,
      [workbook.sections[0]?.id, userIdFor('student')],
    );
    await sql(
      `UPDATE workbook_versions SET created_at = now() - interval '3 minutes' WHERE revision = 1`,
    );
    await save(1, 'Next').expect(200);
    // The latest of that day, and the one that was submitted.
    expect((await versions()).map(({ revision }) => revision)).toEqual([2, 1, -1, -4]);
  });
});

describe('[FR-WBK-005] time spent writing', () => {
  const beatAfter = async (gap: string) => {
    await sql(`UPDATE workbooks SET last_active_at = now() - $1::interval`, [gap]);
    await call('post', `/${workbook.id}/heartbeat`).expect(204);
    return (await read()).activeSeconds;
  };

  it('adds up the time between signs of typing, but not breaks over 5 minutes', async () => {
    await call('post', `/${workbook.id}/heartbeat`).expect(204);
    expect((await read()).activeSeconds).toBe(0);
    expect(await beatAfter('60 seconds')).toBe(60);
    expect(await beatAfter('6 minutes')).toBe(60);
    expect(await beatAfter('4 minutes')).toBe(300);
  });

  it('is only counted by the student', async () => {
    await call('post', `/${workbook.id}/heartbeat`, 'reviewer').expect(403);
  });
});

describe('[FR-WBK-008] sources to cite', () => {
  const paper = {
    authors: ['Uwase, A.', 'Habimana, J.'],
    year: 2024,
    title: 'Counting papyrus',
    publishedIn: 'Journal of Wetlands',
    url: 'https://journal.example/papyrus',
  };

  it('are added, corrected and removed', async () => {
    const id = idIn(await sources('post').send(paper).expect(200));
    expect((await sources('get').expect(200)).body).toEqual({ sources: [{ id, ...paper }] });
    const undated = { ...paper, year: null, url: null };
    await sources('put', `/${id}`).send(undated).expect(204);
    expect((await sources('get')).body).toEqual({ sources: [{ id, ...undated }] });
    await sources('delete', `/${id}`).expect(204);
    await sources('delete', `/${id}`).expect(404);
    await sources('put', `/${id}`).send(paper).expect(404);
    expect((await sources('get')).body).toEqual({ sources: [] });
  });

  it('need an author, a title and a safe address', async () => {
    for (const wrong of [{ authors: [] }, { title: ' ' }, { year: 24 }, { url: 'javascript:x' }]) {
      await sources('post')
        .send({ ...paper, ...wrong })
        .expect(400);
    }
  });

  it('are only for students', async () => {
    await sources('get', '', 'reviewer').expect(403);
  });
});
