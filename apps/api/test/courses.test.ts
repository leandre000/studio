import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CourseDetail, Pathway } from '../src/courses/courses.controller.ts';
import { startTestApi, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;

const read = (path: string, role: Role = 'student') =>
  request(api.server).get(`/api/v1/courses${path}`).set('x-test-role', role);
const pathwayFor = async (role: Role) =>
  ((await read('', role).expect(200)).body as Pathway).courses;

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  await api.database.admin.query(
    `INSERT INTO users (id, email, full_name) VALUES ($1, 'aline@example.test', 'Aline')`,
    [userIdFor('student')],
  );
  await api.database.admin.query(
    `INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
     SELECT gen_random_uuid(), $1, h.id, v.id
       FROM cohorts h, course_versions v JOIN courses c ON c.id = v.course_id
      WHERE c.code = 'RES 202'`,
    [userIdFor('student')],
  );
  // A newer edition, and a draft after it.
  await api.database.admin.query(
    `INSERT INTO course_versions (id, course_id, version_no, status)
     SELECT gen_random_uuid(), id, n, s FROM courses,
       (VALUES (2, 'published'), (3, 'draft')) AS v (n, s) WHERE code = 'RES 202'`,
  );
});
afterAll(() => api.close());

describe('[FR-CRS-001] [FR-STU-001] the pathway', () => {
  it('has the six courses in order, and says which ones the person joined', async () => {
    const courses = await pathwayFor('student');
    expect(courses.map(({ code }) => code)).toEqual([
      'RES 101',
      'RES 202',
      'RES 303',
      'RES 404',
      'RES 505',
      'RES 606',
    ]);
    expect(courses.filter(({ enrolled }) => enrolled).map(({ code }) => code)).toEqual(['RES 202']);
  });

  it("does not show staff other people's courses as their own", async () => {
    const courses = await pathwayFor('admin');
    expect(courses).toHaveLength(6);
    expect(courses.some(({ enrolled }) => enrolled)).toBe(false);
  });

  it('is only for people who are signed in', async () => {
    await request(api.server).get('/api/v1/courses').expect(401);
  });
});

describe('[FR-CRS-002] [FR-CRS-003] [FR-CRS-004] a course', () => {
  it('has its modules in order, with outcomes, word targets, deadlines and the lens', async () => {
    const course = (await read('/RES-202').expect(200)).body as CourseDetail;
    expect(course.prerequisites.map(({ code }) => code)).toEqual(['RES 101']);
    expect(course.modules.map(({ title }) => title)).toEqual([
      'In the field',
      'Maps and data sheets',
      'Care and quality',
    ]);
    expect(course.outcomeCount).toBe(12);
    const [field] = course.modules;
    expect(field?.wordTarget).toBe(4000);
    expect(field?.realWorldLens).toContain('REMA Rwanda');
    expect(field?.outcomes.map(({ code }) => code)).toEqual(['1.1', '1.2', '1.3', '1.4']);
    expect(new Date(field?.dueAt ?? 0).getTime()).toBeGreaterThan(Date.now());
  });

  it('stays the version the person joined, and is the newest published one for others', async () => {
    const mine = (await read('/RES-202').expect(200)).body as CourseDetail;
    const newest = (await read('/RES-202', 'admin').expect(200)).body as CourseDetail;
    expect(mine.modules).toHaveLength(3);
    expect(newest.modules).toHaveLength(0);
  });

  it('can be opened before anything is published in it', async () => {
    const course = (await read('/RES-303').expect(200)).body as CourseDetail;
    expect(course).toMatchObject({ enrolled: false, outcomeCount: 0, modules: [] });
  });

  it('answers plainly for a course that does not exist', async () => {
    await read('/RES-999').expect(404);
    await read('/nonsense').expect(400);
  });
});
