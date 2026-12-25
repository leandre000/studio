import { randomInt } from 'node:crypto';
import type { DB } from '@studio/db';
import { sql, type Transaction } from 'kysely';
import { generateSecret, generateURI, verify } from 'otplib';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { queueEmail } from '../outbox.ts';
import { Problem } from '../problem.ts';
import type { Caller, Identity } from '../request-context.ts';
import type { SecretBox } from '../secret-box.ts';
import { countFailure } from './lockout.ts';
import { hashToken, newToken } from './tokens.ts';

/** Allows for a phone clock that is up to one code early or late. */
const CLOCK_DRIFT_SECONDS = 30;
const RECOVERY_CODES = 10;
/** No 0, 1, I or O, which are easy to misread. 16 of these are 80 random bits. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const newRecoveryCode = (): string =>
  Array.from({ length: 16 }, () => ALPHABET.charAt(randomInt(ALPHABET.length)))
    .join('')
    .replace(/(.{4})(?=.)/g, '$1-');

/** However it was typed. The codes are random enough for a plain hash. */
const hashRecoveryCode = (code: string): string =>
  hashToken(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).toString('hex');

const wrongCode = (advice = 'Wait for a new one and try again.') =>
  new Problem('VALIDATION_FAILED', {
    errors: [{ field: 'body.code', message: `That code did not work. ${advice}` }],
  });

/** Two-step sign-in with an authenticator app (FR-AUTH-005). */
export class MfaService {
  readonly #database: Database;
  readonly #box: SecretBox;
  /** What the authenticator app calls this studio. */
  readonly #name: string;

  constructor(parts: { database: Database; box: SecretBox; name: string }) {
    this.#database = parts.database;
    this.#box = parts.box;
    this.#name = parts.name;
  }

  /** A secret for the authenticator app. Nothing changes until a code confirms it. */
  async begin(identity: Identity): Promise<{ secret: string; uri: string }> {
    const secret = generateSecret();
    return this.#database.as(identity, async (trx) => {
      const sealed = this.#box.seal(secret, contextFor(identity));
      const { rows } = await sql<{ begun: boolean }>`
        SELECT auth_begin_mfa(${sealed}) AS begun`.execute(trx);
      if (!rows[0]?.begun) {
        throw new Problem('FORBIDDEN', { detail: 'Two-step sign-in is already on' });
      }
      const { email } = await trx
        .selectFrom('users')
        .select('email')
        .where('id', '=', identity.userId)
        .executeTakeFirstOrThrow();
      return { secret, uri: generateURI({ issuer: this.#name, label: email, secret }) };
    });
  }

  /** Turns it on. The recovery codes are shown this once. */
  async confirm(
    { identity, session }: Caller,
    code: string,
    address: string | undefined,
  ): Promise<{ token: string; recoveryCodes: string[] }> {
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    const { token, hash } = newToken();
    await this.#database.as(identity, async (trx) => {
      const state = await readState(trx);
      if (!state?.secret_enc || state.enabled) throw wrongCode();
      const step = await this.#stepOf(code, state.secret_enc, null, identity);
      if (step === null) throw wrongCode('Scan the square, and use the code of the new entry.');
      const { rows } = await sql<{ confirmed: boolean }>`
        SELECT auth_confirm_mfa(${state.secret_enc}, ${step},
          ${recoveryCodes.map(hashRecoveryCode)}, ${session.id}, ${hash}, ${newToken().hash}
        ) AS confirmed`.execute(trx);
      if (!rows[0]?.confirmed) throw wrongCode();
      await this.#announce(trx, 'mfa_on', identity.userId, identity, address);
    });
    return { token, recoveryCodes };
  }

  /** Finishes signing in, and returns the session's new token. */
  async pass(
    { identity, session }: Caller,
    given: { code: string } | { recoveryCode: string },
    address: string | undefined,
  ): Promise<string> {
    const { token, hash } = newToken();
    const passed = await this.#database.as(identity, async (trx) => {
      const state = await readState(trx);
      if (!state?.enabled || !state.secret_enc || state.locked) return false;
      const recovery = 'recoveryCode' in given;
      let accepted: boolean;
      let detail = {};
      if (recovery) {
        const { rows } = await sql<{ remaining: number | null }>`
          SELECT auth_use_recovery_code(${hashRecoveryCode(given.recoveryCode)}, ${session.id},
            ${hash}, ${newToken().hash}) AS remaining`.execute(trx);
        const remaining = rows[0]?.remaining ?? null;
        accepted = remaining !== null;
        detail = { remaining };
      } else {
        const step = await this.#stepOf(given.code, state.secret_enc, state.last_step, identity);
        const { rows } = await sql<{ passed: boolean }>`
          SELECT auth_pass_mfa(${step}, ${session.id}, ${hash}, ${newToken().hash}) AS passed
           WHERE ${step}::bigint IS NOT NULL`.execute(trx);
        accepted = rows[0]?.passed ?? false;
      }
      const entry = {
        actorId: identity.userId,
        target: { type: 'user', id: identity.userId },
        address,
      };
      if (!accepted) {
        await writeAudit(trx, { ...entry, action: 'auth.mfa_failed' });
        await countFailure(trx, this.#box, identity.userId, address, identity.userId);
        return false;
      }
      const action = recovery ? 'auth.recovery_code_used' : 'auth.mfa_passed';
      await writeAudit(trx, { ...entry, action, detail });
      return true;
    });
    // Outside the transaction, so the failure stays counted.
    if (!passed) throw wrongCode();
    return token;
  }

  /** For someone turning off their own, or an administrator helping someone locked out. */
  async remove(actor: Identity, userId: string, address: string | undefined): Promise<boolean> {
    return this.#database.as(actor, async (trx) => {
      const { rows } = await sql<{ removed: boolean }>`
        SELECT auth_remove_mfa(${userId}) AS removed`.execute(trx);
      if (!rows[0]?.removed) return false;
      await this.#announce(trx, 'mfa_off', userId, actor, address);
      return true;
    });
  }

  async #announce(
    trx: Transaction<DB>,
    change: 'mfa_on' | 'mfa_off',
    userId: string,
    actor: Identity,
    address: string | undefined,
  ): Promise<void> {
    await writeAudit(trx, {
      action: `auth.${change}`,
      actorId: actor.userId,
      target: { type: 'user', id: userId },
      address,
    });
    await queueEmail(trx, this.#box, {
      userId,
      template: change,
      data: { at: new Date().toISOString() },
    });
  }

  /** Which 30-second step a code belongs to, or `null` if it is wrong or already used. */
  async #stepOf(
    code: string,
    sealed: Buffer,
    lastStep: string | null,
    identity: Identity,
  ): Promise<number | null> {
    const result = await verify({
      secret: this.#box.open(sealed, contextFor(identity)),
      token: code,
      epochTolerance: CLOCK_DRIFT_SECONDS,
      ...(lastStep !== null && { afterTimeStep: Number(lastStep) }),
    });
    return result.valid && 'timeStep' in result ? result.timeStep : null;
  }
}

const contextFor = (identity: Identity): string => `mfa:${identity.userId}`;

async function readState(trx: Transaction<DB>) {
  const { rows } = await sql<{
    secret_enc: Buffer | null;
    enabled: boolean;
    last_step: string | null;
    locked: boolean;
  }>`SELECT * FROM auth_mfa_state()`.execute(trx);
  return rows[0];
}
