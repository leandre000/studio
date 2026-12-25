import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CohortList } from '../src/cohorts/cohorts.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';

let api: TestApi;
const admin = userIdFor('admin');
const student = userIdFor('student');
const reviewer = userIdFor('reviewer');

const send = (
  method: 'get' | 'post' | 'put' | 'patch',
  path: string,
  body?: object,
  role: Role = 'admin',
) => {
  const call = request(api.server)[method](`/api/v1${path}`);
  return call
    .set({ Origin: APP_ORIGIN, 'X-CSRF-Token': TEST_CSRF, 'x-test-role': role })
    .send(body);
};
const run = async <T extends object>(text: string, values: unknown[] = []) =>
  (await api.database.admin.query<T>(text, values)).rows;

const dates = { startsOn: '2027-01-11', endsOn: '2027-12-10' };
const newCohort = async (name: string) =>
  ((await send('post', '/cohorts', { name, ...dates }).expect(201)).body as { id: string }).id;
const cohortNamed = async (name: string) => {
  const { cohorts } = (await send('get', '/cohorts').expect(200)).body as CohortList;
  return cohorts.find((cohort) => cohort.name === name);
};
const placesOf = (userId: string) =>
  run<{ code: string; cohort_id: string }>(
    `SELECT c.code, e.cohort_id FROM enrollments e JOIN course_versions v ON v.id = e.course_version_id
       JOIN courses c ON c.id = v.course_id WHERE e.user_id = $1 ORDER BY c.code`,
    [userId],
  );

beforeAll(async () => {
  api = await startTestApi();
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const role of ['student', 'reviewer', 'admin'] as const) {
    await run(
      `INSERT INTO users (id, email, full_name, status) VALUES ($1, $2 || '@example.test', $2, 'active')`,
      [userIdFor(role), role],
    );
    await run('INSERT INTO user_roles VALUES ($1, $2)', [userIdFor(role), role]);
  }
});
afterAll(() => api.close());

describe('[FR-ADM-003] cohorts', () => {
  it('are made and changed by an administrator', async () => {
    const id = await newCohort('Musanze 2027');
    expect(await cohortNamed('Musanze 2027')).toEqual({
      id,
      name: 'Musanze 2027',
      ...dates,
      students: 0,
      staff: [],
    });
    await send('put', `/cohorts/${id}`, { name: 'Huye 2027', ...dates, endsOn: null }).expect(204);
    expect(await cohortNamed('Huye 2027')).toMatchObject({ endsOn: null });
    const answer = await send('put', `/cohorts/${id}`, {
      name: 'Huye',
      startsOn: '2027-02-01',
      endsOn: '2027-01-01',
    });
    expect(answer.body).toMatchObject({ errors: [{ field: 'body.endsOn' }] });
    await send('put', `/cohorts/${admin}`, { name: 'No', ...dates }).expect(404);
  });

  it('are for administrators only', async () => {
    const id = await newCohort('Closed');
    for (const role of ['student', 'reviewer', 'course_lead', 'funder'] as const) {
      await send('get', '/cohorts', undefined, role).expect(403);
      await send('post', '/cohorts', { name: 'Mine', ...dates }, role).expect(403);
      await send('put', `/cohorts/${id}/staff`, { staff: [] }, role).expect(403);
      await send(
        'put',
        `/cohorts/${id}/students/${student}`,
        { courses: ['RES 101'] },
        role,
      ).expect(403);
    }
  });
});

describe('[FR-AUTH-011] the staff of a cohort', () => {
  const students = async () =>
    (
      (await send('get', '/students', undefined, 'reviewer').expect(200)).body as {
        students: object[];
      }
    ).students.length;

  it('see its students from the moment they are chosen until they are taken off', async () => {
    const id = await newCohort('Staffed');
    await send('put', `/cohorts/${id}/students/${student}`, { courses: ['RES 101'] }).expect(204);
    expect(await students()).toBe(0);
    const staff = [{ id: reviewer, role: 'reviewer' }];
    await send('put', `/cohorts/${id}/staff`, { staff }).expect(204);
    expect(await students()).toBe(1);
    expect(await cohortNamed('Staffed')).toMatchObject({ students: 1, staff });
    await send('put', `/cohorts/${id}/staff`, { staff: [] }).expect(204);
    expect(await students()).toBe(0);

    const entries = await run(
      `SELECT detail FROM audit_log WHERE action = 'cohorts.staff_changed' AND target_id = $1 ORDER BY id`,
      [id],
    );
    expect(entries).toEqual([
      { detail: { from: [], to: staff } },
      { detail: { from: staff, to: [] } },
    ]);
  });

  it('need the role they are chosen for, and lose the place with the role', async () => {
    const id = await newCohort('Roles');
    const answer = await send('put', `/cohorts/${id}/staff`, {
      staff: [{ id: reviewer, role: 'course_lead' }],
    });
    expect(answer.body).toMatchObject({ errors: [{ field: 'body.staff' }] });

    await send('put', `/cohorts/${id}/staff`, { staff: [{ id: reviewer, role: 'reviewer' }] });
    await send('patch', `/users/${reviewer}`, { roles: ['course_lead'] }).expect(204);
    await send('patch', `/users/${reviewer}`, { roles: ['reviewer'] }).expect(204);
    expect(await cohortNamed('Roles')).toMatchObject({ staff: [] });
  });
});

describe('[FR-ADM-003] placing a whole class', () => {
  it('puts everybody on the course, or nobody', async () => {
    const id = await newCohort('Class');
    const other = '019b0000-0000-7000-8000-00000000c1a5';
    await run(
      `INSERT INTO users (id, email, full_name, status) VALUES ($1, 'class@example.test', 'Class', 'invited')`,
      [other],
    );
    await run(`INSERT INTO user_roles VALUES ($1, 'student')`, [other]);
    await run('DELETE FROM enrollments WHERE user_id = $1', [student]);
    const place = (students: string[], courses = ['RES 101']) =>
      send('post', `/cohorts/${id}/students`, { students, courses });

    await place([student, reviewer]).expect(404);
    expect(await placesOf(student)).toEqual([]);
    expect((await place([student], []).expect(400)).body).toMatchObject({
      errors: [{ field: 'body.courses', message: 'Choose at least one course' }],
    });
    await place([student, other]).expect(204);
    for (const person of [student, other]) {
      expect(await placesOf(person)).toEqual([{ code: 'RES 101', cohort_id: id }]);
    }
  });

  it('says so when a student is invited to a cohort without a course', async () => {
    const answer = await send('post', '/users', {
      fullName: 'No Course',
      email: 'no-course@example.test',
      roles: ['student'],
      cohortId: await newCohort('Without'),
    }).expect(400);
    expect(answer.body).toMatchObject({ errors: [{ field: 'body.courses' }] });
  });
});

describe('[FR-ADM-002] [FR-ADM-003] placing a student', () => {
  it('keeps the course they already follow, with its edition, and moves the cohort', async () => {
    const [first, second] = [await newCohort('First'), await newCohort('Second')];
    await run('DELETE FROM enrollments WHERE user_id = $1', [student]);
    const place = (cohort: string, courses: string[]) =>
      send('put', `/cohorts/${cohort}/students/${student}`, { courses });
    await place(first, ['RES 101']).expect(204);
    const [before] = await run('SELECT id, course_version_id FROM enrollments WHERE user_id = $1', [
      student,
    ]);
    await run(
      `INSERT INTO course_versions (id, course_id, version_no, status)
       SELECT gen_random_uuid(), id, 2, 'published' FROM courses WHERE code = 'RES 101'`,
    );
    await place(second, ['RES 101', 'RES 202']).expect(204);
    expect(await placesOf(student)).toEqual([
      { code: 'RES 101', cohort_id: second },
      { code: 'RES 202', cohort_id: second },
    ]);
    expect(
      await run('SELECT id, course_version_id FROM enrollments WHERE user_id = $1', [student]),
    ).toContainEqual(before);
  });

  it('is refused for staff, and for a course that is not published', async () => {
    const id = await newCohort('Refusals');
    await send('put', `/cohorts/${id}/students/${reviewer}`, { courses: ['RES 101'] }).expect(404);
    const answer = await send('put', `/cohorts/${id}/students/${student}`, {
      courses: ['RES 303'],
    });
    expect(answer.body).toMatchObject({
      errors: [{ field: 'body.courses', message: 'RES 303 is not published yet' }],
    });
  });
});

describe('[FR-ADM-003] [FR-ADM-004] inviting people into a cohort', () => {
  const peopleAt = async (domain: string) =>
    (
      (await send('get', `/users?search=%40${domain}`).expect(200)).body as {
        users: {
          fullName: string;
          roles: string[];
          cohorts: { id: string; name: string }[];
          courses: object[];
        }[];
      }
    ).users;

  it('gives one person their place at once', async () => {
    const cohortId = await newCohort('One');
    await send('post', '/users', {
      email: 'grace@one.test',
      fullName: 'Grace Ingabire',
      roles: ['student', 'reviewer'],
      cohortId,
      courses: ['RES 101'],
    }).expect(201);
    expect(await peopleAt('one.test')).toMatchObject([
      {
        fullName: 'Grace Ingabire',
        cohorts: [{ id: cohortId, name: 'One' }],
        courses: [{ code: 'RES 101', cohortId }],
      },
    ]);
    expect(await cohortNamed('One')).toMatchObject({
      students: 1,
      staff: [{ role: 'reviewer' }],
    });
  });

  it('invites a whole list, from a file with commas, semicolons or quotes', async () => {
    const cohortId = await newCohort('List');
    const csv = [
      '\uFEFFName;Email;Role;Courses',
      '"Uwase; Aline";aline@list.test;Student;RES 101 and RES202',
      'Jean ""Jado"" H.;jean@list.test;course lead;',
      ';;;',
      '',
    ].join('\r\n');
    const answer = await send('post', '/users/bulk-invite', { csv, cohortId });
    expect(answer.body).toEqual({ invited: 2 });
    expect(await peopleAt('list.test')).toMatchObject([
      { fullName: 'Uwase; Aline', courses: [{ code: 'RES 101' }, { code: 'RES 202' }] },
      { roles: ['course_lead'], cohorts: [{ name: 'List' }] },
    ]);
    const [emails] = await run<{ n: number }>(
      `SELECT count(*)::int AS n FROM email_outbox o JOIN users u ON u.id = o.user_id
        WHERE u.email LIKE '%@list.test'`,
    );
    expect(emails?.n).toBe(2);

    // The same people, on paper.
    const handed = await send('post', '/users/links', { cohortId }).expect(201);
    expect(handed.body).toMatchObject({
      links: [
        { fullName: 'Jean ""Jado"" H.', kind: 'invitation' },
        { fullName: 'Uwase; Aline', kind: 'invitation' },
      ],
    });
  });

  it('invites nobody if a line is wrong, and names every wrong line', async () => {
    const cohortId = await newCohort('Wrong');
    const csv = `name,email,role,courses
Eric,eric@wrong.test,student,RES 101
,none,boss,RES 999
"Two
lines",two@wrong.test,student,
Eric,ERIC@wrong.test,reviewer,`;
    const answer = await send('post', '/users/bulk-invite', { csv, cohortId }).expect(400);
    const { errors } = answer.body as { errors: { message: string }[] };
    expect(errors.map(({ message }) => message)).toEqual([
      'Line 3: the name is missing or too long',
      'Line 3: the email address is not complete',
      'Line 3: the role has to be student, reviewer, course lead or funder',
      'Line 3: there is no course with that code',
      'Line 4: a student in a cohort needs a course, such as RES 101',
      'Line 6: this email address is in the file twice',
    ]);

    const known = 'name,email,role\nNew,new@wrong.test,student\nOld,ADMIN@example.test,reviewer';
    const second = await send('post', '/users/bulk-invite', { csv: known }).expect(400);
    expect(second.body).toMatchObject({
      errors: [{ message: 'admin@example.test already has an account' }],
    });
    expect(await peopleAt('wrong.test')).toEqual([]);
  });

  it('refuses a file that is not a list of people', async () => {
    const many = `name,email,role\n${'A,a@many.test,student\n'.repeat(201)}`;
    for (const csv of ['hello', 'name,email,role\n', many]) {
      const answer = await send('post', '/users/bulk-invite', { csv }).expect(400);
      expect(answer.body).toMatchObject({ errors: [{ field: 'body.csv' }] });
    }
    await send('post', '/users/bulk-invite', { csv: 'x' }, 'course_lead').expect(403);
  });
});
