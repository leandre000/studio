import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

export { expect };

/**
 * WebKit reports this when a test leaves a page while Next.js still loads the next ones ahead.
 * They come from the same site, where access control does not apply, so nothing was refused.
 */
const STOPPED_PREFETCH = /^\/localhost:3443\/\S+\?_rsc=\S+ due to access control checks\.$/;

/** Every test also fails on a script error, or on anything the security policy blocks. */
export const test = base.extend<{ quiet: undefined }>({
  quiet: [
    async ({ page }, use) => {
      page.on('console', (message) => {
        expect.soft(message.text()).not.toMatch(/Content Security Policy|hydrat/i);
      });
      page.on('pageerror', (error) => {
        if (STOPPED_PREFETCH.test(error.message)) return;
        expect.soft(error.message).toBe('');
      });
      await use(undefined);
    },
    { auto: true },
  ],
});

/** Accessibility, thumb-sized controls and no sideways scrolling (TDB 3.8, 3.13). */
export async function checkPage(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  for (const control of await page.locator('button:visible, a:visible, input:visible').all()) {
    const box = await control.boundingBox();
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(48);
    expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(48);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
