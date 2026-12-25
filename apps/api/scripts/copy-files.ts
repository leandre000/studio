// Copies uploaded files from one storage to another, and compares both afterwards.
//
//   node apps/api/scripts/copy-files.ts copy     To move to another vendor
//   node apps/api/scripts/copy-files.ts lock     A backup, locked with BACKUP_PASSPHRASE
//   node apps/api/scripts/copy-files.ts unlock   Brings such a backup back
//
// Needs FROM_STORAGE_ and TO_STORAGE_ with ENDPOINT, REGION, BUCKET, ACCESS_KEY_ID and
// SECRET_ACCESS_KEY. PLACE is the folder of the backup, such as "production".
// It only copies what is not there yet, so it can be run again after a stop. It never deletes
// anything where it reads. docs/runbooks/move.md says how to change over.
import { Bucket, Lock, LOCK_BYTES, need } from './bucket.ts';

const AT_ONCE = 6;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** What a check of the storage leaves behind when it is stopped half-way. */
const NOT_OURS = 'checks/';

const way = process.argv[2];
if (way !== 'copy' && way !== 'lock' && way !== 'unlock') {
  throw new Error('Usage: copy-files.ts copy|lock|unlock');
}
const from = Bucket.from('FROM_STORAGE');
const to = Bucket.from('TO_STORAGE');
const lock = way === 'copy' ? undefined : new Lock(need('BACKUP_PASSPHRASE'));
const folder = way === 'copy' ? '' : `backups/${need('PLACE')}/files/`;
const goneFolder = way === 'copy' ? '' : `backups/${need('PLACE')}/gone/`;

const source = way === 'unlock' ? folder : '';
const target = way === 'lock' ? folder : '';
const longer = { copy: 0, lock: LOCK_BYTES, unlock: -LOCK_BYTES }[way];

/** Backups can be in the same bucket as files of another place, and are not files themselves. */
const isFile = (key: string) => !key.startsWith(NOT_OURS) && !key.startsWith('backups/');
const read = async (bucket: Bucket, start: string) =>
  new Map(
    (await bucket.list(start))
      .map(({ key, size, savedAt }) => ({ key: key.slice(start.length), size, savedAt }))
      .filter(({ key }) => isFile(key))
      .map((file) => [file.key, file]),
  );

const wanted = await read(from, source);
const there = await read(to, target);
const missing = [...wanted.values()].filter(
  ({ key, size }) => there.get(key)?.size !== size + longer,
);

async function copy(key: string): Promise<void> {
  const bytes = await from.read(source + key);
  const changed =
    way === 'lock' ? lock?.close(bytes) : way === 'unlock' ? lock?.open(bytes) : bytes;
  if (!changed) throw new Error('No lock');
  await to.write(target + key, changed, 'application/octet-stream');
}
const waiting = missing.map(({ key }) => key);
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let key = waiting.pop(); key !== undefined; key = waiting.pop()) await copy(key);
  }),
);

const after = await read(to, target);
const wrong = [...wanted.values()].filter(
  ({ key, size }) => after.get(key)?.size !== size + longer,
);
if (wrong.length > 0) throw new Error(`${wrong.length} files are not the same on both sides`);

// The newest one comes back out, to prove that it can.
const [last] = [...wanted.values()].toSorted((a, b) => Number(b.savedAt) - Number(a.savedAt));
if (last) {
  const original = await from.read(source + last.key);
  const copied = await to.read(target + last.key);
  const isSame =
    way === 'lock'
      ? lock?.open(copied).equals(original)
      : way === 'unlock'
        ? lock?.open(original).equals(copied)
        : copied.equals(original);
  if (!isSame) throw new Error('The newest file came back different');
}

// What somebody deleted stays in the backup for 30 days more, as our privacy notice says.
let removed = 0;
if (way === 'lock') {
  const noted = new Map((await to.list(goneFolder)).map((note) => [note.key, note.savedAt]));
  for (const key of after.keys()) {
    const note = goneFolder + key;
    const since = noted.get(note);
    if (wanted.has(key)) {
      if (since) await to.remove(note);
    } else if (!since) {
      await to.write(note, Buffer.from('gone'), 'text/plain');
    } else if (Date.now() - since.getTime() > KEEP_MS) {
      await to.remove(target + key);
      await to.remove(note);
      removed += 1;
    }
  }
}

const bytes = [...wanted.values()].reduce((sum, { size }) => sum + size, 0);
console.log(
  `${missing.length} copied, ${wanted.size} files (${Math.ceil(bytes / 1e6)} MB) are the same on both sides` +
    (removed > 0 ? `, ${removed} old ones deleted` : ''),
);
