import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { addPerson, joinCourse, joinStaff, openAs } from './people.ts';

type Role = 'student' | 'reviewer' | 'course_lead' | 'admin' | 'funder';

/** In small groups, so that they run beside each other. */
const PAGES: readonly (readonly [Role, readonly string[]])[] = [
  ['student', ['/studio', '/studio/journey', '/studio/courses/RES-202', '/studio/workbook']],
  ['student', ['/studio/evidence', '/studio/feedback', '/studio/portfolio', '/studio/pulse']],
  ['student', ['/studio/live', '/studio/notifications', '/studio/settings']],
  ['reviewer', ['/ops', '/ops/queue', '/ops/cohorts', '/ops/live']],
  ['reviewer', ['/ops/more', '/ops/analytics', '/ops/resources', '/ops/learn']],
  ['course_lead', ['/ops/builder', '/ops/publications', '/ops/reports', '/admin/learning']],
  ['admin', ['/admin/users', '/admin/audit', '/admin/settings']],
  ['funder', ['/impact', '/impact/settings']],
];

const WIDTHS = [320, 390, 768, 1024, 1440, 1920];

for (const [role, paths] of PAGES) {
  const names = paths.join(', ');
  test(`[NFR-USE-002] ${names} fit every screen and can be read in every theme`, async ({ page }, {
    project,
  }) => {
    test.skip(project.name !== 'desktop', 'It sets every width itself');
    const person = await addPerson(role);
    if (role === 'student') await joinCourse(person, 'RES 202');
    if (role === 'reviewer' || role === 'course_lead') await joinStaff(person, role);
    await openAs(page, person, '/');
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        const tooWide = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        expect.soft(tooWide, `${path} at ${width}`).toBeLessThanOrEqual(0);
      }
      for (const theme of ['blue', 'light', 'dark']) {
        await page.evaluate((chosen) => {
          document.documentElement.dataset['effects'] = 'reduced';
          document.documentElement.dataset['theme'] = chosen;
          // A colour that is still changing is paler than it ends up.
          return Promise.allSettled(document.getAnimations().map(({ finished }) => finished));
        }, theme);
        const { violations } = await new AxeBuilder({ page }).withRules('color-contrast').analyze();
        expect.soft(violations, `${path} in ${theme}`).toEqual([]);
      }
    }
  });
}
