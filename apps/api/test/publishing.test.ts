import { runSeed } from '@studio/db/migrations';
import type { Role } from '@studio/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchAllowed } from '../src/egress.ts';
import type { Engagement } from '../src/home/home.controller.ts';
import type { PaperView } from '../src/publishing/paper.ts';
import type { MyPortfolio, StaffPapers } from '../src/publishing/papers.controller.ts';
import type { PortfolioPage } from '../src/publishing/public.controller.ts';
import type { Impact, ReleasedReports, ReportList } from '../src/publishing/reports.controller.ts';
import { APP_ORIGIN, startTestApi, TEST_CSRF, userIdFor, type TestApi } from './helpers.ts';
import { startLocalStorage, type LocalStorage } from './storage-server.ts';

const id = (n: number) => `019b0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const STUDENT = userIdFor('student');
const LEAD = userIdFor('course_lead');
const REVIEWER = userIdFor('reviewer');
const FUNDER = userIdFor('funder');
const DEMO_COHORT = '019b0000-0000-7000-8000-000000000c01';
const OTHER_COHORT = id(701);
const [ENROLLMENT, WORKBOOK, SECTION, EMPTY, SOURCE] = [
  id(711),
  id(712),
  id(713),
  id(714),
  id(715),
];
const [MAP, PHOTO, DRAFT] = [id(721), id(722), id(723)];

let api: TestApi;
let storage: LocalStorage;
const sql = <T extends object>(text: string, values: unknown[] = []) =>
  api.database.admin.query<T>(text, values);
const call = (
  role: Role | null,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
) => {
  const agent = request(api.server);
  return agent[method](`/api/v1${path}`).set({
    ...(role && { 'x-test-role': role }),
    'x-csrf-token': TEST_CSRF,
    origin: APP_ORIGIN,
  });
};
const mine = async () =>
  (await call('student', 'get', '/me/portfolio').expect(200)).body as MyPortfolio;
const forStaff = async (role: Role) =>
  ((await call(role, 'get', '/publications').expect(200)).body as StaffPapers).papers;
const choice = (more: object = {}) => ({
  enrollmentId: ENROLLMENT,
  title: 'Which wetlands hold the most birds?',
  sections: [SECTION],
  evidence: [MAP, PHOTO],
  ...more,
});
interface Answer {
  body: unknown;
  text: string;
}
/** Sends the paper in, and waits until it can be approved. */
async function promote(more: object = {}): Promise<string> {
  const { body } = (await call('student', 'post', '/publications')
    .send(choice(more))
    .expect(201)) as Answer;
  const { id: paperId } = body as { id: string };
  await vi.waitFor(
    async () => {
      expect((await mine()).papers[0]?.status).toBe('pending_approval');
    },
    { timeout: 5000 },
  );
  return paperId;
}
const publish = (paperId: string, visibility: string, keepAnonymisedCopy = false) =>
  call('student', 'patch', `/publications/${paperId}/visibility`).send({
    visibility,
    keepAnonymisedCopy,
  });
const tokenIn = (path: string | null | undefined) => path?.split('/').at(-1) ?? '';

beforeAll(async () => {
  storage = await startLocalStorage(APP_ORIGIN);
  api = await startTestApi({
    env: { ...storage.env, TEST_DATA_ONLY: 'true' },
    fetcher: fetchAllowed,
  });
  await runSeed(api.database.migratorUrl, 'reference');
  await runSeed(api.database.migratorUrl, 'demo');
  for (const [person, name, role] of [
    [STUDENT, 'Aline Uwase', 'student'],
    [LEAD, 'Claire Mukamana', 'course_lead'],
    [REVIEWER, 'Jean Habimana', 'reviewer'],
    [FUNDER, 'Marie Fund', 'funder'],
    [userIdFor('admin'), 'Paul Admin', 'admin'],
  ] as const) {
    await sql(`INSERT INTO users (id, email, full_name, status) VALUES ($1, $2, $3, 'active')`, [
      person,
      `${role}@example.test`,
      name,
    ]);
    await sql('INSERT INTO user_roles VALUES ($1, $2)', [person, role]);
  }
  await api.database.admin.query(`
    INSERT INTO cohorts (id, name, starts_on) VALUES ('${OTHER_COHORT}', 'Huye', '2027-02-01');
    INSERT INTO staff_cohorts (staff_id, cohort_id, role) VALUES
      ('${LEAD}', '${DEMO_COHORT}', 'course_lead'), ('${REVIEWER}', '${DEMO_COHORT}', 'reviewer');
    INSERT INTO enrollments (id, user_id, cohort_id, course_version_id)
      SELECT '${ENROLLMENT}', '${STUDENT}', '${DEMO_COHORT}', v.id FROM course_versions v
        JOIN courses c ON c.id = v.course_id WHERE c.code = 'RES 101';
    INSERT INTO sources (id, owner_id, authors, year, title, published_in)
      VALUES ('${SOURCE}', '${STUDENT}', '{"Keza, D."}', 2024, 'Wetlands', 'REMA');
    INSERT INTO workbooks (id, enrollment_id, module_id, owner_id)
      SELECT '${WORKBOOK}', '${ENROLLMENT}', id, '${STUDENT}' FROM modules
       WHERE title = 'Finding a question';
    INSERT INTO workbook_sections (id, workbook_id, position, title) VALUES
      ('${SECTION}', '${WORKBOOK}', 1, 'Introduction'), ('${EMPTY}', '${WORKBOOK}', 2, 'Findings');
    INSERT INTO artifacts (id, owner_id, enrollment_id, title, description, status, verified_version)
      VALUES ('${MAP}', '${STUDENT}', '${ENROLLMENT}', 'Plot map', 'private note', 'verified', 1),
             ('${PHOTO}', '${STUDENT}', '${ENROLLMENT}', 'Marsh at dawn', '', 'verified', 1),
             ('${DRAFT}', '${STUDENT}', '${ENROLLMENT}', 'Secret draft', '', 'draft', NULL);
    INSERT INTO artifact_versions
           (id, artifact_id, version_no, file_name, file_type, size_bytes, storage_key, state, sha256)
      VALUES (gen_random_uuid(), '${MAP}', 1, 'map.csv', 'csv', 3, 'files/map', 'ready', '1'),
             (gen_random_uuid(), '${PHOTO}', 1, 'dawn.jpg', 'jpg', 3, 'files/dawn', 'ready', '1'),
             (gen_random_uuid(), '${DRAFT}', 1, 'draft.csv', 'csv', 3, 'files/draft', 'ready', '1');
    INSERT INTO comments (id, artifact_id, author_id, body)
      VALUES (gen_random_uuid(), '${MAP}', '${REVIEWER}', 'internal remark');
    INSERT INTO review_items (id, enrollment_id, artifact_id, version_no, submitted_at,
                              first_response_at, decided_at, decided_by, decision)
      SELECT gen_random_uuid(), '${ENROLLMENT}', a, 1, now() - interval '2 hours', now(), now(),
             '${REVIEWER}', 'verified' FROM unnest('{${MAP},${PHOTO}}'::uuid[]) a;
    INSERT INTO evidence_links SELECT '${MAP}', o.id FROM outcomes o
      JOIN modules m ON m.id = o.module_id WHERE m.title = 'Finding a question';`);
  const { default: sharp } = await import('sharp');
  const picture = await sharp({
    create: { width: 60, height: 40, channels: 3, background: '#3a7' },
  })
    .webp()
    .toBuffer();
  storage.files.set('/uploads/files/dawn-small', { bytes: picture, type: 'image/webp' });
  await call('student', 'patch', `/workbooks/${WORKBOOK}/sections/${SECTION}`)
    .send({
      revision: 0,
      contentMd:
        `## Birds\n\n#### Plots\n\nWe counted **ten** plots [(Keza, 2024)](cite:${SOURCE}).\n\n` +
        `![Plot map](evidence:${MAP})\n\n![Secret draft](evidence:${DRAFT})\n\n` +
        '| Plot | Birds |\n| --- | --- |\n| 1 | 12 |\n\n<script>alert(1)</script>',
    })
    .expect(200);
});
afterAll(async () => {
  await api.close();
  await storage.close();
});

describe('a paper', () => {
  let paperId: string;
  let token: string;

  it('[FR-PUB-001] waits until every required outcome of the course is verified', async () => {
    expect((await mine()).courses).toMatchObject([
      { code: 'RES 101', required: 4, verified: 2, isReady: false },
    ]);
    const refused = await call('student', 'post', '/publications').send(choice()).expect(409);
    expect(refused.body).toMatchObject({ code: 'PREREQUISITE_UNMET' });
    await sql(
      `INSERT INTO evidence_links SELECT $1, o.id FROM outcomes o
         JOIN modules m ON m.id = o.module_id WHERE m.title = 'Reading what is known'`,
      [PHOTO],
    );
    const { courses } = await mine();
    expect(courses).toMatchObject([{ required: 4, verified: 4, isReady: true }]);
    // Only what has words, and only what is verified.
    expect(courses[0]?.sections.map(({ title }) => title)).toEqual(['Introduction']);
    expect(courses[0]?.evidence.map(({ title }) => title)).toEqual(['Plot map', 'Marsh at dawn']);
  });

  it('[FR-PUB-002] is put together from written sections and verified evidence only', async () => {
    for (const more of [{ evidence: [DRAFT] }, { sections: [EMPTY] }, { sections: [id(999)] }]) {
      await call('student', 'post', '/publications').send(choice(more)).expect(409);
    }
    await call('student', 'post', '/publications')
      .send(choice({ enrollmentId: id(999) }))
      .expect(404);
    const preview = (
      await call('student', 'post', '/publications/preview').send(choice()).expect(200)
    ).body as PaperView;
    expect(preview).toMatchObject({
      author: 'Aline Uwase',
      course: { code: 'RES 101' },
      references: [{ before: 'Keza, D. (2024). ', title: 'Wetlands.' }],
      evidence: [
        { title: 'Plot map', verifiedBy: 'Jean Habimana', pictureUrl: null },
        { title: 'Marsh at dawn' },
      ],
    });
    const html = preview.parts[0]?.sections[0]?.html ?? '';
    expect(html).toMatch(/<h4>Birds<\/h4>\s*<h5>Plots<\/h5>/);
    expect(html).toContain('<a href="#source-1">(Keza, 2024)</a>');
    expect(html).toContain('<a href="#evidence-1">Evidence 1: Plot map</a>');
    expect(html).not.toMatch(/Secret|script|alert/);
    expect((await mine()).papers).toEqual([]);
  });

  it('[J12] [FR-PUB-003] is approved by a course lead, and never by a reviewer', async () => {
    paperId = await promote();
    await call('reviewer', 'get', '/publications').expect(403);
    await call('reviewer', 'post', `/publications/${paperId}/approve`).expect(403);
    await call('reviewer', 'get', `/publications/${paperId}`).expect(404);
    await call('student', 'post', `/publications/${paperId}/approve`).expect(403);
    await publish(paperId, 'link').expect(409);
    expect(await forStaff('course_lead')).toMatchObject([
      { id: paperId, author: 'Aline Uwase', status: 'pending_approval', cohort: 'Demo cohort' },
    ]);
    // The course lead heard of it, and the administrator did not have to.
    const { rows } = await sql(
      `SELECT user_id FROM notifications WHERE kind = 'paper_waiting' AND publication_id = $1`,
      [paperId],
    );
    expect(rows).toEqual([{ user_id: LEAD }]);
    const news = (await call('course_lead', 'get', '/notifications').expect(200)).body as {
      items: { href: string }[];
    };
    expect(news.items[0]?.href).toBe(`/ops/publications?paper=${paperId}`);

    // Whoever leads another cohort does not even see it.
    await sql('UPDATE staff_cohorts SET cohort_id = $1 WHERE staff_id = $2', [OTHER_COHORT, LEAD]);
    await call('course_lead', 'post', `/publications/${paperId}/approve`).expect(404);
    await sql('UPDATE staff_cohorts SET cohort_id = $1 WHERE staff_id = $2', [DEMO_COHORT, LEAD]);
  });

  it('goes back to the student with a request, and comes again', async () => {
    await call('course_lead', 'post', `/publications/${paperId}/return`)
      .send({ message: 'Name the lake' })
      .expect(204);
    await call('course_lead', 'post', `/publications/${paperId}/approve`).expect(409);
    expect((await mine()).papers).toMatchObject([
      { id: paperId, status: 'returned', changeRequest: 'Name the lake' },
    ]);
    paperId = await promote({ title: 'Birds of the lake' });
    expect((await mine()).papers).toHaveLength(1);
    await call('student', 'post', '/publications').send(choice()).expect(409);
    await call('course_lead', 'post', `/publications/${paperId}/approve`).expect(204);
  });

  it('[NFR-CMP-003] is public only once its author agrees, and each step is kept', async () => {
    expect((await publish(paperId, 'private').expect(200)).body).toEqual({ path: null });
    const { body } = (await publish(paperId, 'link').expect(200)) as Answer;
    token = tokenIn((body as { path: string }).path);
    await publish(paperId, 'portfolio').expect(200);
    await publish(paperId, 'portfolio').expect(200);
    const { rows } = await sql(
      `SELECT kind FROM consents WHERE about_id = $1 ORDER BY accepted_at`,
      [paperId],
    );
    expect(rows).toEqual([{ kind: 'paper_link' }, { kind: 'paper_portfolio' }]);
    expect((await mine()).papers[0]).toMatchObject({
      status: 'published',
      path: `/p/${token}`,
      approvedBy: 'Claire Mukamana',
    });
    const { achievements, moments } = (await call('student', 'get', '/me/engagement').expect(200))
      .body as Engagement;
    expect(achievements.find(({ code }) => code === 'first_publication')?.earnedAt).not.toBeNull();
    expect(moments).toContainEqual(
      expect.objectContaining({ kind: 'achievement', name: 'first_publication' }),
    );
  });

  it('[FR-PUB-005] [FR-PUB-006] shows strangers the paper with its stamp, and nothing private', async () => {
    const { body, text } = (await call(null, 'get', `/public/papers/${token}`).expect(
      200,
    )) as Answer;
    expect(Object.keys(body as object).sort()).toEqual([
      ...['author', 'course', 'evidence', 'parts', 'publishedAt', 'references', 'title'],
    ]);
    const { evidence } = body as PaperView;
    expect(evidence[0]).toMatchObject({
      verifiedBy: 'Jean Habimana',
      outcomes: [{ code: '1.1' }, { code: '1.2' }],
    });
    expect((await fetch(evidence[1]?.pictureUrl ?? '')).status).toBe(200);
    for (const secret of ['@', 'internal remark', 'private note', 'Secret draft', STUDENT, MAP]) {
      expect(text).not.toContain(secret);
    }
  });

  it('has a PDF that opens, with tags for screen readers', async () => {
    const { body } = (await call(null, 'get', `/public/papers/${token}/pdf`).expect(200)) as Answer;
    const file = await fetch((body as { url: string }).url);
    expect(file.headers.get('content-disposition')).toContain('Birds%20of%20the%20lake.pdf');
    const pdf = Buffer.from(await file.arrayBuffer()).toString('latin1');
    expect(pdf.startsWith('%PDF-1.7')).toBe(true);
    for (const part of ['/Marked true', '/StructTreeRoot', '/Lang (en-GB)', '/S /H1', '/S /TH']) {
      expect(pdf).toContain(part);
    }
    expect(pdf).toMatch(/\/S \/Figure[^>]*\/Alt/s);
  });

  it('[J28] [FR-PUB-004] stands in the portfolio, with evidence only after a yes', async () => {
    const { body } = (await call('student', 'post', '/me/portfolio/link').expect(200)) as Answer;
    const { path } = body as { path: string };
    expect(path).toMatch(/^\/portfolio\/[a-z]+-[a-z]+-\d{6}\/[\w-]{43}$/);
    const open = (at = path) =>
      call(null, 'get', `/public${at.replace('/portfolio', '/portfolios')}`);
    const page = async () => (await open().expect(200)).body as PortfolioPage;
    expect(await page()).toMatchObject({
      name: 'Aline Uwase',
      papers: [{ title: 'Birds of the lake', path: `/p/${token}` }],
      evidence: [],
    });
    await call('student', 'put', `/me/portfolio/items/${DRAFT}`).expect(409);
    await call('student', 'put', `/me/portfolio/items/${id(999)}`).expect(404);
    await call('student', 'put', `/me/portfolio/items/${PHOTO}`).expect(204);
    await call('student', 'put', `/me/portfolio/items/${PHOTO}`).expect(204);
    expect((await page()).evidence).toMatchObject([
      { title: 'Marsh at dawn', verifiedBy: 'Jean Habimana' },
    ]);
    expect(
      (await sql(`SELECT 1 FROM consents WHERE kind = 'show_artifact' AND about_id = $1`, [PHOTO]))
        .rowCount,
    ).toBe(1);
    await call('student', 'delete', `/me/portfolio/items/${PHOTO}`).expect(204);
    expect((await page()).evidence).toEqual([]);

    // A paper for people with its link only is not in the portfolio.
    await publish(paperId, 'link').expect(200);
    expect((await page()).papers).toEqual([]);
    await publish(paperId, 'portfolio').expect(200);

    const { body: newer } = (await call('student', 'post', '/me/portfolio/link').expect(
      200,
    )) as Answer;
    await open().expect(404);
    await open(`${path.slice(0, -43)}${'x'.repeat(43)}`).expect(404);
    await call('student', 'delete', '/me/portfolio/link').expect(204);
    await open((newer as { path: string }).path).expect(404);
    expect((await mine()).path).toBeNull();
  });

  it('[FR-ANL-007] is counted once RCIL uses it, as course leads write down', async () => {
    const at = `/publications/${paperId}/adoptions`;
    const brief = { kind: 'research_brief', title: 'Wetland brief 4', adoptedOn: '2027-03-02' };
    const record = async (change: object = {}) =>
      (
        (await call('course_lead', 'post', at)
          .send({ ...brief, ...change })
          .expect(201)) as Answer
      ).body as { id: string };
    const { id: wrong } = await record({ title: 'A mistake' });
    await record();
    await record({ kind: 'community_initiative', title: 'Bird walks in Huye' });
    await call('reviewer', 'post', at).send(brief).expect(403);
    await call('student', 'post', at).send(brief).expect(403);
    await call('course_lead', 'post', `/publications/${MAP}/adoptions`).send(brief).expect(404);
    await call('student', 'delete', `${at}/${wrong}`).expect(403);
    await call('course_lead', 'delete', `${at}/${wrong}`).expect(204);
    await call('course_lead', 'delete', `${at}/${wrong}`).expect(404);
    const [paper] = (await mine()).papers;
    expect(paper?.adoptions).toMatchObject([
      brief,
      { kind: 'community_initiative', title: 'Bird walks in Huye' },
    ]);
    expect((await forStaff('course_lead'))[0]?.adoptions).toEqual(paper?.adoptions);
  });

  it('[J13] [FR-PUB-008] lets funders see totals and published work, and no draft', async () => {
    const { body, text } = (await call('funder', 'get', '/impact').expect(200)) as Answer;
    expect(body as Impact).toMatchObject({
      since: '2027-01-11',
      trainees: 1,
      finished: 1,
      outcomesVerified: 4,
      papersPublished: 1,
      papersUsed: 1,
      cohorts: [{ name: 'Demo cohort', trainees: 1, finished: 1 }],
      papers: [{ title: 'Birds of the lake', author: 'Aline Uwase', path: `/p/${token}` }],
      portfolios: [],
    });
    expect(text).not.toContain('Secret draft');
    await call('student', 'get', '/impact').expect(403);
    await call('funder', 'get', `/publications/${paperId}`).expect(404);
    for (const path of [`/evidence/${DRAFT}`, '/analytics/students', '/me/portfolio', '/reports']) {
      const { status } = await call('funder', 'get', path);
      expect([403, 404], path).toContain(status);
    }
    const { status } = await call('funder', 'get', `/workbooks/${WORKBOOK}`);
    expect([403, 404]).toContain(status);
  });

  it('[J12] stops being public at once when it is taken back', async () => {
    await publish(paperId, 'private').expect(200);
    await call(null, 'get', `/public/papers/${token}`).expect(404);
    await call(null, 'get', '/public/papers/%00').expect(404);
    const { body } = (await publish(paperId, 'link').expect(200)) as Answer;
    const next = tokenIn((body as { path: string }).path);
    expect(next).not.toBe(token);
    await call(null, 'get', `/public/papers/${next}`).expect(200);
    await call('course_lead', 'post', `/publications/${paperId}/revoke`).expect(403);
    await call('admin', 'post', `/publications/${paperId}/revoke`).expect(204);
    await call(null, 'get', `/public/papers/${next}`).expect(404);
    await call(null, 'get', `/public/papers/${next}/pdf`).expect(404);
    expect((await mine()).papers).toEqual([]);
    const { rows } = await sql<{ action: string }>(
      `SELECT action FROM audit_log WHERE action LIKE 'publication.%' OR action LIKE 'portfolio.%'
        ORDER BY id`,
    );
    expect([...new Set(rows.map(({ action }) => action))]).toEqual([
      'publication.sent_in',
      'publication.returned',
      'publication.approved',
      'publication.published',
      'portfolio.link_created',
      'portfolio.link_revoked',
      'publication.adopted',
      'publication.adoption_removed',
      'publication.unpublished',
      'publication.revoked',
    ]);
  });
});

describe('a report', () => {
  const wanted = (more: object = {}) => ({
    title: 'First half',
    cohortId: DEMO_COHORT,
    startsOn: '2020-01-01',
    endsOn: '2099-12-31',
    ...more,
  });
  let reportId: string;

  it('[J29] [FR-PUB-007] covers any cohort for an administrator, and their own for a course lead', async () => {
    await call('reviewer', 'post', '/reports').send(wanted()).expect(403);
    await call('course_lead', 'post', '/reports')
      .send(wanted({ cohortId: null }))
      .expect(400);
    await call('course_lead', 'post', '/reports')
      .send(wanted({ cohortId: OTHER_COHORT }))
      .expect(404);
    await call('course_lead', 'post', '/reports')
      .send(wanted({ endsOn: '2019-01-01' }))
      .expect(400);
    const made = await call('course_lead', 'post', '/reports').send(wanted()).expect(201);
    reportId = (made.body as { id: string }).id;
    const all = wanted({ title: '=1+1', cohortId: null });
    const { body } = (await call('admin', 'post', '/reports').send(all).expect(201)) as Answer;
    const list = async (role: Role) =>
      ((await call(role, 'get', '/reports').expect(200)).body as ReportList).reports.map(
        ({ id: one }) => one,
      );
    expect(await list('course_lead')).toEqual([reportId]);
    expect(await list('admin')).toEqual([(body as { id: string }).id, reportId]);
  });

  it('holds totals and no names', async () => {
    const { body } = (await call('course_lead', 'get', `/reports/${reportId}`).expect(
      200,
    )) as Answer;
    const { csv, pdf } = body as { csv: string; pdf: string };
    const text = await (await fetch(csv)).text();
    const [head, row, ...rest] = text.replace('\ufeff', '').split('\r\n');
    expect(head).toMatch(/^Cohort,Course,Trainees,Finished the course,Required outcomes,/);
    expect(row).toBe('Demo cohort,RES 101 Research Methods & Applied Writing,1,1,4,4,2,2,2,2,0');
    expect(rest).toEqual(['']);
    expect(text).not.toContain('Aline');
    expect(Buffer.from(await (await fetch(pdf)).arrayBuffer()).toString('latin1')).toContain(
      '/StructTreeRoot',
    );
  });

  it('[J29] reaches a funder once it is released, until it is withdrawn', async () => {
    const released = async () =>
      ((await call('funder', 'get', '/reports/released').expect(200)).body as ReleasedReports)
        .reports;
    expect(await released()).toEqual([]);
    await call('funder', 'get', `/reports/${reportId}`).expect(404);
    const send = (role: Role, funderId = FUNDER) =>
      call(role, 'post', `/reports/${reportId}/releases`).send({ funderId });
    await send('course_lead').expect(403);
    await send('admin', REVIEWER).expect(404);
    await send('admin').expect(204);
    expect(await released()).toMatchObject([{ id: reportId, title: 'First half' }]);
    await call('funder', 'get', `/reports/${reportId}`).expect(200);
    const { funders, reports } = (await call('admin', 'get', '/reports').expect(200))
      .body as ReportList;
    expect(funders).toEqual([{ id: FUNDER, fullName: 'Marie Fund' }]);
    expect(reports.find(({ id: one }) => one === reportId)?.releasedTo).toEqual(funders);

    await call('admin', 'delete', `/reports/${reportId}/releases/${FUNDER}`).expect(204);
    expect(await released()).toEqual([]);
    await call('funder', 'get', `/reports/${reportId}`).expect(404);
    await send('admin').expect(204);
    expect(await released()).toHaveLength(1);
  });
});

describe('[J30] [FR-PUB-009] erasing the author', () => {
  it('takes the paper offline, and keeps a copy without a name only where that was chosen', async () => {
    const paperId = await promote({ title: 'Birds of the lake' });
    await call('admin', 'post', `/publications/${paperId}/approve`).expect(204);
    const { body } = (await publish(paperId, 'portfolio', true).expect(200)) as Answer;
    const token = tokenIn((body as { path: string }).path);
    const { body: link } = (await call('student', 'post', '/me/portfolio/link').expect(
      200,
    )) as Answer;
    const portfolio = (link as { path: string }).path.replace('/portfolio', '/public/portfolios');
    await call('student', 'put', `/me/portfolio/items/${PHOTO}`).expect(204);
    await call(null, 'get', portfolio).expect(200);
    const { rows: before } = await sql<{ pdf_key: string }>(
      'SELECT pdf_key FROM publications WHERE id = $1',
      [paperId],
    );

    await call('admin', 'delete', `/users/${STUDENT}`).expect(204);
    await call(null, 'get', portfolio).expect(404);
    await call(null, 'get', `/public/papers/${token}`).expect(404);
    expect((await sql('SELECT id, status FROM publications')).rows).toEqual([
      { id: paperId, status: 'checking' },
    ]);
    await vi.waitFor(
      async () => {
        const { rows } = await sql('SELECT 1 FROM publications WHERE pdf_key IS NOT NULL');
        expect(rows).toHaveLength(1);
        expect(storage.files.has(`/uploads/${before[0]?.pdf_key ?? ''}`)).toBe(false);
      },
      { timeout: 5000 },
    );

    // A course lead has no part in it any more. An administrator reads it, then lets it out.
    expect(await forStaff('course_lead')).toEqual([]);
    expect(await forStaff('admin')).toMatchObject([
      { id: paperId, status: 'checking', author: 'Former RCIL trainee' },
    ]);
    await call('admin', 'post', `/publications/${paperId}/approve`).expect(204);
    const { body: copy, text } = (await call(null, 'get', `/public/papers/${token}`).expect(
      200,
    )) as Answer;
    expect(copy).toMatchObject({
      author: 'Former RCIL trainee',
      evidence: [{ verifiedBy: 'Jean Habimana', pictureUrl: null }, { pictureUrl: null }],
    });
    expect(text).not.toContain('Aline');
    const { rows } = await sql(`SELECT 1 FROM consents WHERE kind = 'anonymised_copy'`);
    expect(rows).toHaveLength(1);
  });

  it('names a former member of staff no more, and makes the PDF again', async () => {
    const keyOf = async () =>
      (await sql<{ pdf_key: string }>('SELECT pdf_key FROM publications')).rows[0]?.pdf_key;
    const before = await keyOf();
    await call('admin', 'delete', `/users/${REVIEWER}`).expect(204);
    await vi.waitFor(
      async () => {
        expect(await keyOf()).not.toBe(before);
      },
      { timeout: 5000 },
    );
    const { body } = (await call('funder', 'get', '/impact').expect(200)) as Answer;
    const token = tokenIn((body as Impact).papers[0]?.path);
    const { text } = await call(null, 'get', `/public/papers/${token}`).expect(200);
    expect(text).toContain('Former RCIL staff');
    expect(text).not.toContain('Jean Habimana');
  });
});
