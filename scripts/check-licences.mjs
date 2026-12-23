// Fails when a package that ships to users has a licence outside this list.
import { execFileSync } from 'node:child_process';

const allowed = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  // Data about browsers, used while building.
  'CC-BY-4.0',
  'ISC',
  'MIT',
  'MIT-0',
  'OFL-1.1',
  'Python-2.0',
  'Unlicense',
]);

// LGPL, used unchanged and only on the server, to open and redraw photos (docs/decisions.md).
const exceptions = [/^libheif-js$/, /^@img\/sharp(-libvips)?-/];

const output = execFileSync('pnpm', ['--recursive', 'licenses', 'list', '--prod', '--json'], {
  encoding: 'utf8',
});
/** @type {Record<string, { name: string }[]>} */
const byLicence = output.trim().startsWith('{') ? JSON.parse(output) : {};

const isAllowed = (/** @type {string} */ licence) =>
  licence
    .replace(/[()]/g, '')
    .split(' OR ')
    .some((option) => option.split(' AND ').every((part) => allowed.has(part)));

const refused = Object.entries(byLicence)
  .filter(([licence]) => !isAllowed(licence))
  .map(([licence, packages]) => ({
    licence,
    names: packages
      .map(({ name }) => name)
      .filter((name) => !exceptions.some((exception) => exception.test(name))),
  }))
  .filter(({ names }) => names.length > 0);
for (const { licence, names } of refused) {
  console.error(`${licence}: ${names.join(', ')}`);
}
if (refused.length > 0) process.exit(1);
console.log(`Licences are fine: ${Object.keys(byLicence).join(', ')}`);
