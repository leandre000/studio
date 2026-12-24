import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Download, type Page } from '@playwright/test';

export { expect };

/**
 * WebKit reports this for each request that is cut off when a test leaves or reloads a page.
 * They go to the same site, where access control does not apply, so nothing was refused.
 */
const CUT_OFF_REQUEST = /^\/localhost:3443\/\S+ due to access control checks\.$/;

/**
 * WebKit writes this line itself when a page is left while it reads or keeps a copy, also when
 * the page handles the failure. One that nobody handles has the name "Unhandled Promise Rejection".
 */
const CUT_OFF_COPY = 'Cache API operation failed: Context is stopped';

/**
 * WebKit writes this for every style that it refuses. The line that this file adds for the same
 * style says which one it was, so that one decides.
 */
const STYLE_REFUSED =
  "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";

/** The WebKit in Playwright 1.64 refuses the style that it puts inside each `<select>` itself. */
const SAFARI_SELECT = 'Content Security Policy: inline [text-overflow:inherit] ';

/** Every test also fails on a script error, or on anything the security policy blocks. */
export const test = base.extend<{ quiet: undefined }>({
  quiet: [
    async ({ page, browser }, use, info) => {
      // The browser's own message does not say what it refused.
      await page.addInitScript(() => {
        addEventListener('securitypolicyviolation', (event) => {
          const { target, blockedURI, sourceFile, lineNumber, columnNumber, sample } = event;
          const what = target instanceof Element ? target.outerHTML.slice(0, 300) : 'the page';
          const place = `${sourceFile}:${lineNumber}:${columnNumber}`;
          console.error(`Content Security Policy: ${blockedURI} [${sample}] ${place} ${what}`);
        });
      });
      page.on('console', (message) => {
        const text = message.text();
        if (text === STYLE_REFUSED || text.includes(SAFARI_SELECT)) return;
        // Firefox writes it with hyphens.
        expect.soft(text).not.toMatch(/Content.Security.Policy|hydrat/i);
      });
      page.on('pageerror', (error) => {
        const whole = `${error.name}: ${error.message}`;
        if (CUT_OFF_REQUEST.test(error.message) || whole === CUT_OFF_COPY) return;
        expect.soft(whole).toBe('');
      });
      await use(undefined);
      if (info.status === info.expectedStatus) return;
      // Playwright shows only the first page of a test, and some have two or three people.
      for (const [at, other] of browser
        .contexts()
        .flatMap((context) => context.pages())
        .entries()) {
        const shown = await other
          .locator('body')
          .ariaSnapshot({ timeout: 2_000 })
          .catch(() => 'It gives no answer, so the page itself hangs.');
        console.log(`Page ${at + 1} of ${info.title}: ${new URL(other.url()).pathname}\n${shown}`);
      }
    },
    { auto: true },
  ],
});

/** WebKit 27 on Linux writes an underscore where a file's name has a space. */
export const nameOf = async (download: Promise<Download>): Promise<string> =>
  (await download).suggestedFilename().replaceAll('_', ' ');

/** Accessibility, thumb-sized controls and no sideways scrolling (TDB 3.8, 3.13). */
export async function checkPage(page: Page): Promise<void> {
  // Halfway through fading in, colours are paler than they end up. Some never end, like the orb.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // All at once: a message that goes away meanwhile would leave a control that never comes back.
  const tooSmall = await page
    .locator('button:visible, a:visible, input:visible')
    .evaluateAll((controls) =>
      controls
        .map((control) => ({ box: control.getBoundingClientRect(), html: control.outerHTML }))
        .filter(({ box }) => Math.round(Math.min(box.width, box.height)) < 48)
        .map(({ box, html }) => `${box.width} x ${box.height}: ${html.slice(0, 200)}`),
    );
  expect(tooSmall).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
