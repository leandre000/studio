import { test } from '@playwright/test';

// Temporary: which step makes this version of Safari refuse a style. Removed again in this PR.
test('which styles are refused', async ({ page, browser }) => {
  const hash = (text: string) =>
    crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(text))
      .then((bytes) => `'sha256-${Buffer.from(bytes).toString('base64')}'`);
  const known = 'p{color:red}';
  await page.route('**/style-check', async (route) =>
    route.fulfill({
      contentType: 'text/html',
      headers: {
        'Content-Security-Policy': `style-src 'self' 'nonce-abc' 'report-sample' ${await hash(known)}`,
      },
      body: '<!doctype html><body>',
    }),
  );
  await page.goto('/style-check');
  const seen = await page.evaluate(async () => {
    const events: string[] = [];
    addEventListener('securitypolicyviolation', (event) => {
      events.push(
        `${event.effectiveDirective}|${event.sample}|${event.target === document ? 'document' : 'element'}`,
      );
    });
    const known = 'p{color:red}';
    const other = 'p{color:blue}';
    const make = (text: string | null, nonce: 'before' | 'after' | 'never') => {
      const style = document.createElement('style');
      if (nonce === 'before') style.setAttribute('nonce', 'abc');
      if (text !== null) style.innerHTML = text;
      if (nonce === 'after') style.setAttribute('nonce', 'abc');
      return style;
    };
    const steps: Record<string, () => void> = {
      'fragment, known, never': () => {
        new DocumentFragment().append(make(known, 'never'));
      },
      'fragment, known, after': () => {
        new DocumentFragment().append(make(known, 'after'));
      },
      'fragment, other, before': () => {
        new DocumentFragment().append(make(other, 'before'));
      },
      'fragment, other, after': () => {
        new DocumentFragment().append(make(other, 'after'));
      },
      'fragment, empty, never': () => {
        new DocumentFragment().append(make(null, 'never'));
      },
      'fragment first, then known text': () => {
        const style = make(null, 'never');
        new DocumentFragment().append(style);
        style.innerHTML = 'p{color:red}';
      },
      'alone, known': () => void make(known, 'never'),
      'alone, other, after': () => void make(other, 'after'),
      'in a div in a fragment, known': () => {
        const box = document.createElement('div');
        box.append(make(known, 'never'));
        new DocumentFragment().append(box);
      },
      'document, known, never': () => {
        document.head.append(make(known, 'never'));
      },
      'document, other, after': () => {
        document.head.append(make(other, 'after'));
      },
      'document, empty, never': () => {
        document.head.append(make(null, 'never'));
      },
      'fragment to document, other, after': () => {
        const fragment = new DocumentFragment();
        fragment.append(make(other, 'after'));
        document.head.append(fragment);
      },
      'document, other, after, then removed': () => {
        const style = make(other, 'after');
        document.head.append(style);
        style.remove();
      },
      'fragment, other, after, then removed': () => {
        const style = make(other, 'after');
        new DocumentFragment().append(style);
        style.remove();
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
});
