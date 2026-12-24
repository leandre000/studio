import { AwsV4Signer } from 'aws4fetch';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { fetchAllowed } from '../src/egress.ts';
import { FileStorage, type StorageSettings } from '../src/evidence/storage.ts';

// Pasting a secret into GitHub easily adds a line break.
export const need = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing`);
  return value;
};

export interface Stored {
  key: string;
  size: number;
  savedAt: Date;
}

/** File storage as the scripts for backups and moving use it. The API never lists files. */
export class Bucket extends FileStorage {
  readonly #settings: StorageSettings;

  constructor(settings: StorageSettings) {
    super(settings, fetchAllowed);
    this.#settings = settings;
  }

  /** Reads its settings from variables that begin like this, such as `FROM_STORAGE`. */
  static from(start: string): Bucket {
    return new Bucket({
      endpoint: need(`${start}_ENDPOINT`),
      region: need(`${start}_REGION`),
      bucket: need(`${start}_BUCKET`),
      accessKeyId: need(`${start}_ACCESS_KEY_ID`),
      secretAccessKey: need(`${start}_SECRET_ACCESS_KEY`),
    });
  }

  async list(prefix = ''): Promise<Stored[]> {
    const { endpoint, bucket, region, accessKeyId, secretAccessKey } = this.#settings;
    const found: Stored[] = [];
    let next: string | undefined;
    do {
      const url = new URL(`${endpoint}/${bucket}`);
      url.search = new URLSearchParams({
        'list-type': '2',
        'encoding-type': 'url',
        prefix,
        ...(next && { 'continuation-token': next }),
      }).toString();
      const signed = await new AwsV4Signer({
        url: url.href,
        accessKeyId,
        secretAccessKey,
        region,
        service: 's3',
      }).sign();
      const answer = await fetchAllowed(
        signed.url.href,
        { headers: signed.headers },
        new Set([url.hostname]),
      );
      if (!answer.ok) throw new Error(`Storage answered ${answer.status} to a list`);
      const xml = await answer.text();
      for (const [, one = ''] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
        const key = decodeURIComponent((textOf(one, 'Key') ?? '').replaceAll('+', ' '));
        // Some storages list folders too.
        if (key.endsWith('/')) continue;
        const savedAt = new Date(textOf(one, 'LastModified') ?? '');
        found.push({ key, size: Number(textOf(one, 'Size')), savedAt });
      }
      next = textOf(xml, 'NextContinuationToken');
    } while (next);
    return found;
  }
}

function textOf(xml: string, name: string): string | undefined {
  // eslint-disable-next-line security/detect-non-literal-regexp -- `name` is written above
  const text = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1];
  return text?.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
}

const MARK = Buffer.from('RCIL1');
const SALT = 16;
const IV = 12;
const TAG = 16;
/** How much longer a file is when it is locked. */
export const LOCK_BYTES = MARK.length + SALT + IV + TAG;

/** Locks files with a passphrase (AES-256-GCM), and opens them again. */
export class Lock {
  readonly #passphrase: string;
  readonly #salt = randomBytes(SALT);
  readonly #keys = new Map<string, Buffer>();

  constructor(passphrase: string) {
    this.#passphrase = passphrase;
  }

  close(bytes: Buffer): Buffer {
    const iv = randomBytes(IV);
    const cipher = createCipheriv('aes-256-gcm', this.#keyFor(this.#salt), iv);
    const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
    return Buffer.concat([MARK, this.#salt, iv, cipher.getAuthTag(), body]);
  }

  /** Fails when the passphrase is another one, or when a single byte has changed. */
  open(locked: Buffer): Buffer {
    if (!locked.subarray(0, MARK.length).equals(MARK)) throw new Error('This file is not locked');
    const salt = locked.subarray(MARK.length, MARK.length + SALT);
    const iv = locked.subarray(MARK.length + SALT, LOCK_BYTES - TAG);
    const tag = locked.subarray(LOCK_BYTES - TAG, LOCK_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', this.#keyFor(salt), iv, {
      authTagLength: TAG,
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(locked.subarray(LOCK_BYTES)), decipher.final()]);
  }

  /** Slow on purpose, so it is worked out once for each run. */
  #keyFor(salt: Buffer): Buffer {
    const name = salt.toString('hex');
    const key =
      this.#keys.get(name) ??
      scryptSync(this.#passphrase, salt, 32, { N: 2 ** 16, maxmem: 128 * 2 ** 20 });
    this.#keys.set(name, key);
    return key;
  }
}
