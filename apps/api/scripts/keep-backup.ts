// Puts copies of the database into a private storage, or brings one back.
//
//   node apps/api/scripts/keep-backup.ts put <folder>
//   node apps/api/scripts/keep-backup.ts list
//   node apps/api/scripts/keep-backup.ts get <name or "newest"> <folder>
//
// Needs BACKUP_STORAGE_ENDPOINT, _REGION, _BUCKET, _ACCESS_KEY_ID and _SECRET_ACCESS_KEY, and
// PLACE, such as "production". The copies have to be encrypted already (scripts/backup.sh).
/* eslint-disable security/detect-non-literal-fs-filename -- chosen by the person or pipeline that runs it */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Bucket, need } from './bucket.ts';

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** Kept in any case, so that a backup that stopped long ago does not leave us with nothing. */
const KEEP_LAST = 7;

const [what, ...rest] = process.argv.slice(2);
const storage = Bucket.from('BACKUP_STORAGE');
const place = `backups/${need('PLACE')}/database/`;
const all = async () =>
  (await storage.list(place)).toSorted((a, b) => Number(b.savedAt) - Number(a.savedAt));

if (what === 'put' && rest[0]) {
  const names = (await readdir(rest[0])).filter((name) => name.endsWith('.gpg'));
  for (const name of names) {
    const bytes = await readFile(join(rest[0], name));
    await storage.write(place + name, bytes, 'application/octet-stream');
    if (!(await storage.read(place + name)).equals(bytes))
      throw new Error('It came back different');
    console.log(`Kept ${name}`);
  }
  const old = (await all())
    .slice(KEEP_LAST)
    .filter(({ savedAt }) => Date.now() - savedAt.getTime() > KEEP_MS);
  for (const { key } of old) await storage.remove(key);
  if (old.length > 0) console.log(`Deleted ${old.length} that were older than 30 days`);
} else if (what === 'list') {
  for (const { key, size } of await all()) console.log(`${basename(key)}  ${size} bytes`);
} else if (what === 'get' && rest[0] && rest[1]) {
  const [name, folder] = rest;
  const found = (await all()).find(({ key }) => name === 'newest' || basename(key) === name);
  if (!found) throw new Error('There is no such backup');
  const path = join(folder, basename(found.key));
  await writeFile(path, await storage.read(found.key), { mode: 0o600 });
  console.log(path);
} else {
  throw new Error('Usage: keep-backup.ts put <folder> | list | get <name|newest> <folder>');
}
