import { setTimeout } from 'node:timers/promises';
import { MFA_REQUIRED_ROLES, type Role } from '@studio/shared';
import type { Request } from 'express';
import { sql } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { queueEmail } from '../outbox.ts';
import { Problem } from '../problem.ts';
import type { Caller, Identity } from '../request-context.ts';
import type { SecretBox } from '../secret-box.ts';
import { countFailure } from './lockout.ts';
import { deadLink, linkTo } from './links.ts';
import {
  DECOY_HASH,
  hashPassword,
  refuseLeaked,
  verifyPassword,
  type LeakCheck,
} from './passwords.ts';
import { hashToken, newToken, readSessionToken } from './tokens.ts';

/** Where a request came from, for the session list and the audit log. */
export interface Origin {
  address: string | undefined;
  userAgent: string | undefined;
}

export interface Invitation {
  email: string;
  fullName: string;
  invitedBy: string | null;
  expiresAt: string;
}

/** Long enough to hide whether an account was found. */
const EVEN_ANSWER_MS = 300;

async function evenly<T>(work: Promise<T>): Promise<T> {
  const [result] = await Promise.allSettled([work, setTimeout(EVEN_ANSWER_MS)]);
  if (result.status === 'rejected') throw result.reason;
  return result.value;
}

const wrongDetails = () =>
  new Problem('AUTH_REQUIRED', { detail: 'That email and password do not match' });

function secondStep(session: {
  roles: Role[];
  mfa_enabled: boolean;
  mfa_passed: boolean;
}): Caller['mfa'] {
  if (session.mfa_enabled) return session.mfa_passed ? 'done' : 'verify';
  const needed = session.roles.some((role) => MFA_REQUIRED_ROLES.some((staff) => staff === role));
  return needed ? 'set_up' : 'done';
}

/** Signing in and out, and choosing a password (FR-AUTH-001 to 004, 008, 009). */
export class IdentityService {
  readonly #database: Database;
  readonly #box: SecretBox;
  readonly #isLeaked: LeakCheck;
  readonly #appOrigin: string;

  constructor(parts: {
    database: Database;
    box: SecretBox;
    isLeaked: LeakCheck;
    appOrigin: string;
  }) {
    this.#database = parts.database;
    this.#box = parts.box;
    this.#isLeaked = parts.isLeaked;
    this.#appOrigin = parts.appOrigin;
  }

  readonly readCaller = async (request: Request): Promise<Caller | null> => {
    const token = readSessionToken(request);
    if (!token) return null;
    const session = await this.#database.as(null, async (trx) => {
      const { rows } = await sql<{
        session_id: string;
        user_id: string;
        csrf_secret: Buffer;
        roles: Role[];
        mfa_enabled: boolean;
        mfa_passed: boolean;
      }>`SELECT * FROM auth_use_session(${hashToken(token)})`.execute(trx);
      return rows[0];
    });
    if (!session) return null;
    const { user_id: userId, roles } = session;
    return {
      identity: { userId, roles },
      session: { id: session.session_id, csrfToken: session.csrf_secret.toString('base64url') },
      mfa: secondStep(session),
    };
  };

  /** Returns the session token. Every kind of failure looks and takes the same. */
  async signIn(email: string, password: string, origin: Origin): Promise<string> {
    return evenly(this.#signIn(email, password, origin));
  }

  async #signIn(email: string, password: string, origin: Origin): Promise<string> {
    const user = await this.#database.as(null, async (trx) => {
      const { rows } = await sql<{
        id: string;
        password_hash: string | null;
        locked: boolean;
      }>`SELECT * FROM auth_find_user(${email})`.execute(trx);
      return rows[0];
    });
    const stored = user && !user.locked ? user.password_hash : null;
    const matches = await verifyPassword(password, stored ?? DECOY_HASH);
    if (!user || !stored || !matches) {
      await this.#recordFailure(user, origin);
      throw wrongDetails();
    }
    const token = await this.#startSession(user.id, origin, 'auth.sign_in');
    if (!token) throw wrongDetails();
    return token;
  }

  async #recordFailure(
    user: { id: string; locked: boolean } | undefined,
    origin: Origin,
  ): Promise<void> {
    await this.#database.as(null, async (trx) => {
      const target = user && { type: 'user', id: user.id };
      const entry = { actorId: null, address: origin.address, ...(target && { target }) };
      await writeAudit(trx, { ...entry, action: 'auth.sign_in_failed' });
      if (!user || user.locked) return;
      await countFailure(trx, this.#box, user.id, origin.address);
    });
  }

  /** `null` if the account is locked or no longer active. */
  async #startSession(userId: string, origin: Origin, action: string): Promise<string | null> {
    const { token, hash } = newToken();
    const id = newId();
    return this.#database.as(null, async (trx) => {
      const { rows } = await sql<{ created: boolean }>`
        SELECT auth_create_session(${id}, ${userId}, ${hash}, ${newToken().hash},
          ${origin.address ?? null}, ${origin.userAgent?.slice(0, 300) ?? null}) AS created
      `.execute(trx);
      if (!rows[0]?.created) return null;
      await writeAudit(trx, {
        action,
        actorId: null,
        target: { type: 'user', id: userId },
        detail: { sessionId: id },
        address: origin.address,
      });
      return token;
    });
  }

  /** False if there is no such session of theirs. */
  async endSession(
    identity: Identity,
    sessionId: string,
    address: string | undefined,
  ): Promise<boolean> {
    return this.#database.as(identity, async (trx) => {
      const ended = await trx
        .updateTable('sessions')
        .set({ revoked_at: sql`now()` })
        .where('id', '=', sessionId)
        // Administrators can see other people's sessions, but this is for one's own.
        .where('user_id', '=', identity.userId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (ended.numUpdatedRows === 0n) return false;
      await writeAudit(trx, {
        action: 'auth.sign_out',
        actorId: identity.userId,
        target: { type: 'session', id: sessionId },
        address,
      });
      return true;
    });
  }

  async endOtherSessions(
    identity: Identity,
    keptSessionId: string,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const ended = await trx
        .updateTable('sessions')
        .set({ revoked_at: sql`now()` })
        .where('user_id', '=', identity.userId)
        .where('id', '!=', keptSessionId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (ended.numUpdatedRows === 0n) return;
      await writeAudit(trx, {
        action: 'auth.sign_out_others',
        actorId: identity.userId,
        target: { type: 'user', id: identity.userId },
        address,
      });
    });
  }

  /** For changes that a borrowed, signed-in computer must not be able to make. */
  async checkOwnPassword(
    identity: Identity,
    password: string,
    address: string | undefined,
  ): Promise<void> {
    const account = await this.#database.as(identity, async (trx) => {
      const { rows } = await sql<{ password_hash: string; locked: boolean }>`
        SELECT found.password_hash, found.locked FROM users, auth_find_user(users.email) AS found
         WHERE users.id = ${identity.userId}`.execute(trx);
      return rows[0];
    });
    if (account?.locked) {
      throw new Problem('RATE_LIMITED', {
        detail: 'Too many wrong passwords. Wait, or choose a new one with "Forgot password"',
      });
    }
    if (!account || !(await verifyPassword(password, account.password_hash))) {
      // The same count as for signing in. Otherwise this would be the place to guess it.
      await this.#database.as(identity, async (trx) => {
        const target = { type: 'user', id: identity.userId };
        const actorId = identity.userId;
        await writeAudit(trx, { action: 'auth.password_failed', actorId, target, address });
        await countFailure(trx, this.#box, identity.userId, address, actorId);
      });
      throw new Problem('VALIDATION_FAILED', {
        errors: [{ field: 'body.password', message: 'That is not your password' }],
      });
    }
  }

  /** Says nothing about whether the address has an account. */
  async startReset(email: string, address: string | undefined): Promise<void> {
    const { token, hash } = newToken();
    const work = this.#database.as(null, async (trx) => {
      const { rows } = await sql<{ user_id: string | null }>`
        SELECT auth_start_reset(${newId()}, ${email}, ${hash}) AS user_id`.execute(trx);
      const userId = rows[0]?.user_id;
      if (!userId) return;
      await queueEmail(trx, this.#box, {
        userId,
        template: 'password_reset',
        data: { link: linkTo(this.#appOrigin, 'new-password', token) },
      });
      await writeAudit(trx, {
        action: 'auth.reset_requested',
        actorId: null,
        target: { type: 'user', id: userId },
        address,
      });
    });
    await evenly(work);
  }

  /** Signs the person out everywhere, then in again here. */
  async finishReset(token: string, password: string, origin: Origin): Promise<string> {
    await refuseLeaked(password, this.#isLeaked);
    const passwordHash = await hashPassword(password);
    const userId = await this.#database.as(null, async (trx) => {
      const { rows } = await sql<{ user_id: string | null }>`
        SELECT auth_finish_reset(${hashToken(token)}, ${passwordHash}) AS user_id`.execute(trx);
      const changed = rows[0]?.user_id;
      if (!changed) throw deadLink();
      await queueEmail(trx, this.#box, {
        userId: changed,
        template: 'password_changed',
        data: { at: new Date().toISOString() },
      });
      return changed;
    });
    return this.#mustStartSession(userId, origin, 'auth.password_reset');
  }

  async findInvitation(token: string): Promise<Invitation> {
    const invitation = await this.#database.as(null, async (trx) => {
      const { rows } = await sql<{
        email: string;
        full_name: string;
        invited_by: string | null;
        expires_at: Date;
      }>`SELECT * FROM auth_find_invitation(${hashToken(token)})`.execute(trx);
      return rows[0];
    });
    if (!invitation) throw deadLink();
    return {
      email: invitation.email,
      fullName: invitation.full_name,
      invitedBy: invitation.invited_by,
      expiresAt: invitation.expires_at.toISOString(),
    };
  }

  async acceptInvitation(token: string, password: string, origin: Origin): Promise<string> {
    await refuseLeaked(password, this.#isLeaked);
    const passwordHash = await hashPassword(password);
    const userId = await this.#database.as(null, async (trx) => {
      const { rows } = await sql<{ user_id: string | null }>`
        SELECT auth_accept_invitation(${hashToken(token)}, ${passwordHash}) AS user_id
      `.execute(trx);
      return rows[0]?.user_id;
    });
    if (!userId) throw deadLink();
    return this.#mustStartSession(userId, origin, 'auth.invitation_accepted');
  }

  async #mustStartSession(userId: string, origin: Origin, action: string): Promise<string> {
    const token = await this.#startSession(userId, origin, action);
    if (!token) throw new Problem('FORBIDDEN');
    return token;
  }
}
