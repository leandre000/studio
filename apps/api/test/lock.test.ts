import { expect, it } from 'vitest';
import { Lock, LOCK_BYTES } from '../scripts/bucket.ts';

it('[NFR-REL-003] a locked backup of a file opens only with its passphrase, and unchanged', () => {
  const file = Buffer.from('a photo from the field');
  const locked = new Lock('one').close(file);
  expect(locked.length).toBe(file.length + LOCK_BYTES);
  expect(locked.includes('photo')).toBe(false);
  expect(new Lock('one').open(locked)).toEqual(file);
  expect(() => new Lock('two').open(locked)).toThrow();
  locked[locked.length - 1] = (locked.at(-1) ?? 0) ^ 1;
  expect(() => new Lock('one').open(locked)).toThrow();
  expect(() => new Lock('one').open(file)).toThrow('not locked');
});
