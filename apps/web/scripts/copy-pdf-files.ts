// Puts the parts of the PDF reader that it loads by itself where the website serves them from.
// They run apart from the page, so they are not built together with it.
import { cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')));
const to = fileURLToPath(new URL('../public/pdf/', import.meta.url));

rmSync(to, { recursive: true, force: true });
for (const folder of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) {
  cpSync(join(from, folder), join(to, folder), { recursive: true });
}
cpSync(join(from, 'legacy/build/pdf.worker.min.mjs'), join(to, 'worker.mjs'));
