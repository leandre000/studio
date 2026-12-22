/** Counts words the same way in the browser and on the server (FR-WBK-004). */
export function countWords(text: string): number {
  // A word has a letter or a digit in it. "1,000", "it's" and "water-edge" are one each.
  return text.match(/[\p{L}\p{N}][^\s\u2013\u2014]*/gu)?.length ?? 0;
}
