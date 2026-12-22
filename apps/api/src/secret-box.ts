import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Encrypts values kept in the database. Each value carries the name of its key, so a
 * new key can be put first while old values stay readable (TDB 5.7).
 */
export class SecretBox {
  readonly #keys: ReadonlyMap<string, Buffer>;
  readonly #current: readonly [string, Buffer];

  constructor(keys: readonly (readonly [string, Buffer])[]) {
    const [current] = keys;
    if (!current) throw new Error('SecretBox needs a key');
    this.#keys = new Map(keys);
    this.#current = current;
  }

  /** `context` ties the value to its row, so it cannot be moved to another one. */
  seal(value: string, context: string): Buffer {
    const [name, key] = this.#current;
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(Buffer.from(context));
    const sealed = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([
      Buffer.from([name.length]),
      Buffer.from(name, 'ascii'),
      iv,
      cipher.getAuthTag(),
      sealed,
    ]);
  }

  open(sealed: Buffer, context: string): string {
    let at = 0;
    const take = (length: number) => sealed.subarray(at, (at += length));
    const name = take(take(1).readUInt8()).toString('ascii');
    const key = this.#keys.get(name);
    if (!key) throw new Error(`No encryption key named ${name}`);
    const decipher = createDecipheriv(ALGORITHM, key, take(IV_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(take(TAG_BYTES));
    decipher.setAAD(Buffer.from(context));
    return Buffer.concat([decipher.update(sealed.subarray(at)), decipher.final()]).toString('utf8');
  }
}
