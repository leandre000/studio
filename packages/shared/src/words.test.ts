import { expect, it } from 'vitest';
import { countWords } from './words.ts';

it.each([
  ['', 0],
  ['  \n ', 0],
  ['Three transects of 100 m', 5],
  ["The river's water-edge, at 1,000 m.", 6],
  ['Ibishanga by’u Rwanda', 3],
  ['before \u2014 after', 2],
  ['before\u2014after', 2],
  ['- * ...', 0],
])('[FR-WBK-004] counts the words in %j', (text, count) => {
  expect(countWords(text)).toBe(count);
});
