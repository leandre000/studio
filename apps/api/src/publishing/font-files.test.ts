import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FONT_FILES } from './font-files.ts';

describe('[FR-PUB-001] the letters of a paper', () => {
  it.each([
    [FONT_FILES.plain, '400-normal'],
    [FONT_FILES.italic, '400-italic'],
    [FONT_FILES.bold, '600-normal'],
    [FONT_FILES.boldItalic, '600-italic'],
  ])('are those of the font package (%#)', async (face, name) => {
    for (const [part, text] of [
      ['latin', face.latin],
      ['latin-ext', face.more],
    ]) {
      const file = `@fontsource/source-serif-4/files/source-serif-4-${part}-${name}.woff`;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of the font package
      const bytes = await readFile(fileURLToPath(import.meta.resolve(file)));
      expect(text).toBe(bytes.toString('base64'));
    }
  });
});
