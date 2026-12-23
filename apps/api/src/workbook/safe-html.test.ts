import { countWords } from '@studio/shared';
import { describe, expect, it } from 'vitest';
import { safeHtml, textOf } from './safe-html.ts';

describe('[FR-WBK-012] [NFR-SEC-003] text from students', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)><script>alert(1)</script></svg>',
    '<svg><style><img src=x onerror=alert(1)></style></svg>',
    '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
    '<iframe src="https://evil.test"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<object data="x"></object><embed src="x">',
    '<form action="https://evil.test"><input name=a><button>Go</button></form>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href=" jav&#x09;ascript:alert(1)">x</a>',
    '<a href="data:text/html,<script>alert(1)</script>">x</a>',
    '<a href="//evil.test">x</a>',
    '<p style="position:fixed" onclick="alert(1)" class="s-btn" id="root">x</p>',
    '<style>body{display:none}</style>',
    '<base href="https://evil.test"><meta http-equiv="refresh" content="0"><link rel=stylesheet href=x>',
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
    '<textarea><script>alert(1)</script></textarea>',
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](vbscript:msgbox(1))',
    '![x](x" onerror="alert(1))',
    '[x]: javascript:alert(1)\n\n[x]',
    '<<script>script>alert(1)<</script>/script>',
    '```"><script>alert(1)</script>\nx\n```',
  ])('cannot carry anything that runs: %s', (attack) => {
    const html = safeHtml(attack);
    // What is left as text is escaped, so only real tags and attributes matter here.
    expect(html).not.toMatch(
      /<\/?(?:script|img|svg|math|style|iframe|object|embed|form|input|button|base|meta|link|noscript|textarea)\b/i,
    );
    expect(html).not.toMatch(/<[^>]*\s(?:on\w+|style|class|id|src|srcdoc)\s*=/i);
    expect(html).not.toMatch(/href="(?!https?:|mailto:)[^"]*"/i);
  });

  it('keeps headings, lists, tables, quotes and links', () => {
    const html = safeHtml(
      '## Plots\n\nTen **quadrats**, see [REMA](https://rema.gov.rw).\n\n- one\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n\n> why',
    );
    for (const part of [
      '<h2>Plots</h2>',
      '<strong>quadrats</strong>',
      '<a href="https://rema.gov.rw" rel="noopener noreferrer nofollow">REMA</a>',
      '<li>one</li>',
      '<td align="right">2</td>',
      '<blockquote>',
    ]) {
      expect(html).toContain(part);
    }
  });

  it('[FR-WBK-007] marks evidence and citations, and shows no other picture', () => {
    const id = '00000000-0000-7000-8000-000000000001';
    const rel = 'rel="noopener noreferrer nofollow"';
    expect(safeHtml(`![Quadrat 7](evidence:${id})`)).toContain(
      `<a href="evidence:${id}" ${rel}></a>`,
    );
    expect(safeHtml(`[(Uwase, 2024)](cite:${id})`)).toContain(
      `<a href="cite:${id}" ${rel}>(Uwase, 2024)</a>`,
    );
    expect(safeHtml('![x](https://elsewhere.example/x.png)')).not.toContain('elsewhere');
    expect(safeHtml('![x](evidence:"onerror="alert(1))')).not.toMatch(/onerror|alert/);
  });

  it('[FR-WBK-004] counts words, not markup', () => {
    const words = (markdown: string) => countWords(textOf(safeHtml(markdown)));
    expect(words('# Plots\n\nTen **quad**rats\n\n- one\n- two')).toBe(5);
    expect(words('| a | b |\n|---|---|\n| 1 | 2 |')).toBe(4);
    expect(words('Soil & water, [REMA](https://rema.gov.rw/a/b)')).toBe(3);
  });
});
