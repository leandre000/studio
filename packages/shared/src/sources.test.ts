import { describe, expect, it } from 'vitest';
import { citationOf, referenceOf, referencesIn, type Source } from './sources.ts';

const source = (parts: Partial<Source> = {}): Source => ({
  id: '00000000-0000-7000-8000-000000000001',
  authors: ['Uwase, A.'],
  year: 2024,
  title: 'Counting papyrus',
  publishedIn: 'Journal of Wetlands',
  url: null,
  ...parts,
});

describe('[FR-WBK-008] citing a source', () => {
  it.each([
    [['Uwase, A.'], 2024, '(Uwase, 2024)'],
    [['Uwase, A.', 'Habimana, J.'], 2024, '(Uwase & Habimana, 2024)'],
    [['Uwase, A.', 'Habimana, J.', 'Keza, D.'], 2024, '(Uwase et al., 2024)'],
    [
      ['Rwanda Environment Management Authority'],
      null,
      '(Rwanda Environment Management Authority, n.d.)',
    ],
  ])('%j, %s becomes %s', (authors, year, expected) => {
    expect(citationOf({ authors, year })).toBe(expected);
  });

  it('writes the whole reference', () => {
    expect(referenceOf(source({ authors: ['Uwase, A.', 'Habimana, J.'] }))).toEqual({
      before: 'Uwase, A., & Habimana, J. (2024). ',
      title: 'Counting papyrus.',
      after: ' Journal of Wetlands.',
      url: null,
    });
  });

  it('lists what is cited once, by author and year', () => {
    const ids = ['1', '2', '3', '4'].map((end) => `00000000-0000-7000-8000-00000000000${end}`);
    const [a = '', b = '', c = '', unused = ''] = ids;
    const sources = [
      source({ id: a, year: 2024 }),
      source({ id: b, authors: ['Bizimana, P.'] }),
      source({ id: c, year: 2019 }),
      source({ id: unused, authors: ['Abe, K.'] }),
    ];
    const texts = [
      `One [(x)](cite:${a}) and [(y)](cite:${b})`,
      `[(x)](cite:${a}) [(z)](cite:${c})`,
    ];
    expect(referencesIn(texts, sources).map(({ id }) => id)).toEqual([b, c, a]);
  });
});
