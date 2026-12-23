import { randomUUID } from 'node:crypto';
import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CourseVersion, CourseVersions } from '../src/builder/builder.controller.ts';
import type { CourseDetail } from '../src/courses/courses.controller.ts';
import type { ResourceList } from '../src/resources/resources.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;

const send = (
  method: 'get' | 'post' | 'put' | 'delete',
  path: string,
  body?: object,
  role: Role = 'course_lead',
) => {
  const call = request(api.server)[method](`/api/v1${path}`);
  return call
    .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': TEST_CSRF, 'x-test-role': role })
    .send(body);
};
const run = async <T extends object>(text: string, values: unknown[] = []) =>
  (await api.database.admin.query<T>(text, values)).rows;

const start = async (course: string, role?: Role) =>
  ((await send('post', '/course-versions', { course }, role).expect(201)).body as { id: string })
    .id;
const read = async (id: string, role?: Role) =>
  (await send('get', `/course-versions/${id}`, undefined, role).expect(200)).body as CourseVersion;
const contentOf = ({ revision, prerequisites, modules }: CourseVersion) => ({
  revision,
  prerequisites,
  modules,
});
const courseOf = async (role: Role, code: string) =>
  (await send('get', `/courses/${code}`, undefined, role).expect(200)).body as CourseDetail;
const versionsOf = async (code: string, role?: Role) => {
  const { courses } = (await send('get', '/course-versions', undefined, role).expect(200))
    .body as CourseVersions;
  return courses.find((course) => course.code === code);
};

const outcome = {
  title: 'Asking well',
  description: 'Write a question that data can answer',
  required: true,
  milestone: 'methodology',
  rubric: [{ criterion: 'It is open', notYet: 'Yes or no', meets: 'How or why', further: '' }],
};
const newModule = (title: string, outcomes = [outcome]) => ({
  id: randomUUID(),
  title,
  wordTarget: 800,
  dueAt: '2027-03-01T23:59:00+02:00',
  realWorldLens: null,
  outcomes,
});

const COHORT = '019b0000-0000-7000-8000-000000000c01';

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of ['student', 'reviewer', 'course_lead', 'admin'] as const) {
    await run(
      `INSERT INTO users (id, email, full_name, status) VALUES ($1, $2 || '@example.test', $2, 'active')`,
      [userIdFor(role), role],
    );
    await run('INSERT INTO user_roles VALUES ($1, $2)', [userIdFor(role), role]);
  }
  await run(
    `INSERT INTO staff_cohorts (staff_id, cohort_id, role) VALUES ($1, $2, 'course_lead')`,
    [userIdFor('course_lead'), COHORT],
  );
  await run(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), $1, $2, v.id FROM course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [userIdFor('student'), COHORT],
  );
});
afterAll(() => api.close());

describe('[FR-ADM-001] who writes a course', () => {
  it('lets a course lead change the courses their students take, and no others', async () => {
    expect(await versionsOf('RES 202')).toMatchObject({
      mayEdit: true,
      versions: [{ versionNo: 1, status: 'published', students: 1, modules: 3 }],
    });
    expect(await versionsOf('RES 101')).toMatchObject({ mayEdit: false });
    await send('post', '/course-versions', { course: 'RES 101' }).expect(403);
  });

  it('is not for reviewers and students', async () => {
    for (const role of ['reviewer', 'student'] as const) {
      await send('get', '/course-versions', undefined, role).expect(403);
      await send('post', '/course-versions', { course: 'RES 202' }, role).expect(403);
    }
  });

  it('keeps a course lead away from the draft of a course that is not theirs', async () => {
    const id = await start('RES 101', 'admin');
    const draft = await read(id);
    expect(draft.mayEdit).toBe(false);
    await send('put', `/course-versions/${id}`, contentOf(draft)).expect(403);
    await send('post', `/course-versions/${id}/publish`, { revision: 0 }).expect(403);
    await send('delete', `/course-versions/${id}`).expect(403);
    await send('delete', `/course-versions/${id}`, undefined, 'admin').expect(204);
    await send('get', `/course-versions/${id}`, undefined, 'admin').expect(404);
  });
});

describe('[FR-ADM-001] a draft', () => {
  it('starts empty for a course without content, and says what is missing', async () => {
    const id = await start('RES 303', 'admin');
    expect(await read(id, 'admin')).toMatchObject({ versionNo: 1, modules: [], students: [] });
    const nothing = await send(
      'post',
      `/course-versions/${id}/publish`,
      { revision: 0 },
      'admin',
    ).expect(400);
    expect(nothing.body).toMatchObject({ errors: [{ message: 'Add at least one module' }] });

    const modules = [newModule('', [{ ...outcome, title: '' }]), newModule('Second', [])];
    await send(
      'put',
      `/course-versions/${id}`,
      { revision: 0, prerequisites: ['RES 101'], modules },
      'admin',
    ).expect(200, { revision: 1 });
    const gaps = await send(
      'post',
      `/course-versions/${id}/publish`,
      { revision: 1 },
      'admin',
    ).expect(400);
    expect((gaps.body as { errors: { message: string }[] }).errors.map((e) => e.message)).toEqual([
      'Module 1 needs a title',
      'Outcome 1.1 needs a title',
      'Module 2 needs at least one outcome',
    ]);
  });

  it('is saved as a whole, in the order it is given', async () => {
    const id = await start('RES 202');
    expect(await start('RES 202')).toBe(id);
    const draft = await read(id);
    expect(draft).toMatchObject({
      versionNo: 2,
      status: 'draft',
      mayEdit: true,
      students: [{ versionNo: 1, count: 1 }],
    });
    expect(draft.modules.map(({ title }) => title)).toEqual([
      'In the field',
      'Maps and data sheets',
      'Care and quality',
    ]);
    const [field, maps] = draft.modules;
    const added = newModule('Before you go');
    await send('put', `/course-versions/${id}`, {
      ...contentOf(draft),
      modules: [maps, added, field],
    }).expect(200, { revision: 1 });

    const saved = await read(id);
    expect(saved.modules).toEqual([maps, { ...added, dueAt: '2027-03-01T21:59:00.000Z' }, field]);
    // Students see nothing of it.
    expect((await courseOf('student', 'RES-202')).modules[0]?.title).toBe('In the field');
  });

  it('is not overwritten by somebody who has an older copy', async () => {
    const id = await start('RES 202');
    const draft = await read(id);
    const answer = await send('put', `/course-versions/${id}`, {
      ...contentOf(draft),
      revision: draft.revision - 1,
    }).expect(409);
    expect(answer.body).toMatchObject({ code: 'CONFLICT_REVISION' });
  });

  it('[FR-CRS-003] cannot ask for itself first', async () => {
    const id = await start('RES 202');
    const answer = await send('put', `/course-versions/${id}`, {
      ...contentOf(await read(id)),
      prerequisites: ['RES 202'],
    }).expect(400);
    expect(answer.body).toMatchObject({ errors: [{ field: 'body.prerequisites' }] });
  });

  it('takes no module from another version', async () => {
    const id = await start('RES 202');
    const draft = await read(id);
    const published = (await versionsOf('RES 202'))?.versions.at(-1);
    const [taken] = (await read(published?.id ?? '')).modules;
    await send('put', `/course-versions/${id}`, {
      ...contentOf(draft),
      modules: [taken],
    }).expect(403);
    expect(await read(id)).toEqual(draft);
  });
});

describe('[J11] [FR-ADM-002] publishing', () => {
  it('gives new students the new version, and leaves the others and their files alone', async () => {
    const before = await courseOf('student', 'RES-202');
    const field = before.modules[0];
    await run(
      `INSERT INTO teaching_resources (id, uploader_id, module_id, title, kind, file_name,
         file_type, size_bytes, storage_key, sha256, state)
       VALUES (gen_random_uuid(), $1, $2, 'Species list', 'handout', 'a.pdf', 'pdf', 10, 'files/a', '\\x00', 'ready')`,
      [userIdFor('reviewer'), field?.id],
    );
    const id = await start('RES 202');
    const { revision } = await read(id);
    await send('post', `/course-versions/${id}/publish`, { revision }).expect(204);

    expect(await courseOf('student', 'RES-202')).toEqual(before);
    const fresh = await courseOf('reviewer', 'RES-202');
    expect(fresh.modules.map(({ title }) => title)).toEqual([
      'Maps and data sheets',
      'Before you go',
      'In the field',
    ]);
    expect(fresh.modules[1]?.outcomes).toMatchObject([
      { code: '2.1', description: outcome.description, rubric: outcome.rubric },
    ]);
    expect((await versionsOf('RES 202'))?.versions).toMatchObject([
      { versionNo: 2, status: 'published', students: 0 },
      { versionNo: 1, status: 'retired', students: 1 },
    ]);

    // The file is with the module in both versions.
    const { resources } = (
      await send('get', `/resources?moduleId=${fresh.modules[2]?.id}`, undefined, 'reviewer')
    ).body as ResourceList;
    expect(resources).toMatchObject([{ title: 'Species list' }]);
    expect(
      await run(`SELECT action FROM audit_log WHERE target_id = $1 ORDER BY id`, [id]),
    ).toEqual([{ action: 'course.draft_started' }, { action: 'course.published' }]);
  });

  it('is the end of changing that version, even for an administrator', async () => {
    const newest = (await versionsOf('RES 202'))?.versions[0];
    const version = await read(newest?.id ?? '', 'admin');
    expect(version.mayEdit).toBe(false);
    await send('put', `/course-versions/${version.id}`, contentOf(version), 'admin').expect(409);
    await send('delete', `/course-versions/${version.id}`, undefined, 'admin').expect(409);
  });
});
