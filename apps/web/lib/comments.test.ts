import { describe, expect, it } from 'vitest';
import { findQuote, quoteAt } from './comments.ts';

const TEXT = 'We counted ten plots. On the east bank we counted ten plots again.';

describe('[FR-FDB-001] the place of a comment', () => {
  it('is found again after the text around it changed', () => {
    const quote = quoteAt(TEXT, 11, 20);
    expect(quote).toEqual({ quote: 'ten plots', quoteBefore: 'We counted ' });
    expect(findQuote(`In June. ${TEXT}`, quote)).toBe(20);
  });

  it('is the right one when the same words come twice', () => {
    const second = TEXT.lastIndexOf('ten plots');
    const quote = quoteAt(TEXT, second, second + 9);
    expect(findQuote(TEXT, quote)).toBe(second);
    expect(findQuote(`A start. ${TEXT}`, quote)).toBe(second + 9);
  });

  it('is gone with the words, and never there for a whole section', () => {
    expect(findQuote('Nothing of it is left', quoteAt(TEXT, 11, 20))).toBeUndefined();
    expect(findQuote(TEXT, { quote: '', quoteBefore: '' })).toBeUndefined();
  });
});
