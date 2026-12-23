import { test } from '@playwright/test';
import { addPerson, joinStaff, openAs } from './people.ts';

// Temporary: which step makes this version of Safari refuse a style. Removed again in this PR.
test('where the studio does it', async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener('securitypolicyviolation', (event) => {
      const { effectiveDirective, sample, sourceFile, lineNumber, columnNumber } = event;
      const place = `${sourceFile}:${lineNumber}:${columnNumber}`;
      console.log(`STYLE ${effectiveDirective}|${sample}|${place}`);
    });
  });
  page.on('console', (message) => {
    const { url, lineNumber, columnNumber } = message.location();
    console.log(`${message.text()} @ ${url}:${lineNumber}:${columnNumber}`);
  });
  const reviewer = await addPerson('reviewer');
  await joinStaff(reviewer, 'reviewer');
  await openAs(page, reviewer, '/ops/queue');
  console.log('STYLE now the dialog');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Student').fill('A');
  console.log('STYLE now a list');
  await page.getByLabel('Time to answer').click();
  await page.waitForTimeout(500);
});

test('which style attributes are refused', async ({ page, browser }) => {
  await page.route('**/style-check', (route) =>
    route.fulfill({
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': "style-src 'self' 'nonce-abc' 'report-sample'" },
      body: '<!doctype html><body>',
    }),
  );
  await page.goto('/style-check');
  const seen = await page.evaluate(async () => {
    const events: string[] = [];
    addEventListener('securitypolicyviolation', (event) => {
      events.push(`${event.effectiveDirective}|${event.sample}`);
    });
    const box = () => {
      const made = document.createElement('div');
      made.style.position = 'relative';
      made.style.flex = '1';
      made.style.overflow = 'hidden auto';
      return made;
    };
    const steps: Record<string, () => void> = {
      'box alone': () => {
        box();
      },
      'box in the document': () => {
        document.body.append(box());
      },
      'box in a fragment': () => {
        new DocumentFragment().append(box());
      },
      'box inside another in a fragment': () => {
        const outer = box();
        outer.append(box());
        new DocumentFragment().append(outer);
      },
      'fragment to document': () => {
        const fragment = new DocumentFragment();
        fragment.append(box());
        document.body.append(fragment);
      },
      'a copy': () => {
        box().cloneNode(true);
      },
      'an empty attribute': () => {
        document.createElement('div').setAttribute('style', '');
      },
      'a select with options': () => {
        const select = document.createElement('select');
        select.style.position = 'absolute';
        select.append(document.createElement('option'));
        document.body.append(select);
      },
      'innerHTML of an svg': () => {
        document.createElement('div').innerHTML = '<svg style="fill:red"></svg>';
      },
    };
    const lines: string[] = [];
    for (const [name, step] of Object.entries(steps)) {
      events.length = 0;
      step();
      await new Promise((resolve) => setTimeout(resolve, 100));
      lines.push(`STYLE ${name}: ${events.join(' ; ') || 'fine'}`);
    }
    return lines;
  });
  console.log(`STYLE ${browser.version()}\n${seen.join('\n')}`);
  throw new Error('This check is temporary, so nobody merges it.');
});
