import { argon2, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Logger } from 'pino';
import { z } from 'zod';
import { fetchAllowed } from '../egress.ts';
import { Problem } from '../problem.ts';

/** Length is the only rule: no required symbols, no forced changes (TDB 5.2). */
export const newPassword = z.string().min(12, 'Use 12 characters or more').max(256);

const derive = promisify(argon2);

/** Tune on the production host until a hash takes 200 to 400 ms (TDB 5.2). */
const COST = { memory: 19_456, passes: 2, parallelism: 1 };
const HASH_BYTES = 32;

const encode = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '');

/** The usual Argon2 text format, which records its own cost. */
export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const hash = await derive('argon2id', {
    message: password,
    nonce,
    tagLength: HASH_BYTES,
    ...COST,
  });
  const { memory, passes, parallelism } = COST;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${encode(nonce)}$${encode(hash)}`;
}

const FORMAT = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/;

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, memory, passes, parallelism, nonce, hash] = FORMAT.exec(stored) ?? [];
  if (nonce === undefined || hash === undefined) throw new Error('Unknown password hash format');
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive('argon2id', {
    message: password,
    nonce: Buffer.from(nonce, 'base64'),
    tagLength: expected.length,
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
  });
  return timingSafeEqual(actual, expected);
}

/** Checked when there is no account, so the answer takes as long as for a real one. */
export const DECOY_HASH = await hashPassword(randomBytes(16).toString('hex'));

export type LeakCheck = (password: string) => Promise<boolean>;

const LEAK_CHECK_WAIT_MS = 3_000;

/**
 * Asks Have I Been Pwned whether a password has leaked. Only the first five characters of
 * its hash are sent, which thousands of passwords share. If the service is down, people
 * can still choose a password.
 */
export function leakCheck(logger: Logger, fetcher = fetchAllowed): LeakCheck {
  return async (password) => {
    // SHA-1 is what the service uses. It protects nothing here.
    const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
    try {
      const response = await fetcher(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
        headers: { 'Add-Padding': 'true', 'User-Agent': 'password-check' },
        signal: AbortSignal.timeout(LEAK_CHECK_WAIT_MS),
      });
      if (!response.ok) throw new Error(`Answered ${response.status}`);
      const lines = (await response.text()).split(/\r?\n/);
      // Padding lines have a count of 0.
      return lines.some((line) => {
        const [suffix, count] = line.split(':');
        return suffix === hash.slice(5) && Number(count) > 0;
      });
    } catch (error) {
      logger.warn({ err: error }, 'leaked password check failed');
      return false;
    }
  };
}

export async function refuseLeaked(password: string, isLeaked: LeakCheck): Promise<void> {
  if (!(await isLeaked(password))) return;
  throw new Problem('VALIDATION_FAILED', {
    errors: [
      {
        field: 'body.password',
        message: 'This password has appeared in a known leak. Please choose another.',
      },
    ],
  });
}
