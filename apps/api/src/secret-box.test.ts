import { expect, it } from 'vitest';
import { SecretBox } from './secret-box.ts';

const old = ['old', Buffer.alloc(32, 1)] as const;
const current = ['new', Buffer.alloc(32, 2)] as const;

it('reads values sealed with an older key', () => {
  const sealed = new SecretBox([old]).seal('a link', 'row 1');
  expect(new SecretBox([current, old]).open(sealed, 'row 1')).toBe('a link');
  expect(() => new SecretBox([current]).open(sealed, 'row 1')).toThrow(
    'No encryption key named old',
  );
});

it('refuses a value that was changed or moved to another row', () => {
  const box = new SecretBox([current]);
  const sealed = box.seal('a link', 'row 1');
  expect(() => box.open(sealed, 'row 2')).toThrow();
  sealed.writeUInt8(sealed.readUInt8(sealed.length - 1) ^ 1, sealed.length - 1);
  expect(() => box.open(sealed, 'row 1')).toThrow();
});
