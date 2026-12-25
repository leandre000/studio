/**
 * Writes src/publishing/font-files.ts from the font package: `node apps/api/scripts/font-files.ts`.
 * Run it after updating @fontsource/source-serif-4.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const faces = {
  plain: '400-normal',
  italic: '400-italic',
  bold: '600-normal',
  boldItalic: '600-italic',
};
const read = async (name: string) => {
  const file = `@fontsource/source-serif-4/files/source-serif-4-${name}.woff`;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of the font package
  return (await readFile(fileURLToPath(import.meta.resolve(file)))).toString('base64');
};

const lines = await Promise.all(
  Object.entries(faces).map(
    async ([face, name]) => `  ${face}: {
    latin:
      '${await read(`latin-${name}`)}',
    more:
      '${await read(`latin-ext-${name}`)}',
  },`,
  ),
);
// eslint-disable-next-line security/detect-non-literal-fs-filename -- always the same file
await writeFile(
  new URL('../src/publishing/font-files.ts', import.meta.url),
  `/**
 * The letters of Source Serif 4, as text, because the host leaves font files out of the program.
 * Made by scripts/font-files.ts. SIL Open Font License 1.1, https://openfontlicense.org
 */
export const FONT_FILES = {
${lines.join('\n')}
};
`,
);
