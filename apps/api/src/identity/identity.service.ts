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
const deadLink = () =>
  new Problem('NOT_FOUND', { detail: 'This link has expired or has already been used' });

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
      }>`SELECT * FROM auth_use_session(${hashToken(token)})`.execute(trx);
      return rows[0];
    });
    if (!session) return null;
    const { user_id: userId, roles } = session;
    return {
      identity: { userId, roles },
      session: { id: session.session_id, csrfToken: session.csrf_secret.toString('base64url') },
      // Until two-step sign-in is built, nobody can pass it, so accounts that need it cannot open anything.
      mfaPending:
        session.mfa_enabled ||
        roles.some((role) => MFA_REQUIRED_ROLES.some((required) => required === role)),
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
        mfa_enabled: boolean;
      }>`SELECT * FROM auth_find_user(${email})`.execute(trx);
      return rows[0];
    });
    const stored = user && !user.locked ? user.password_hash : null;
    const matches = await verifyPassword(password, stored ?? DECOY_HASH);
    if (!user || !stored || !matches) {
      await this.#recordFailure(user, origin);
      throw wrongDetails();
    }
    // The second step is not built yet, so an account that needs it stays shut.
    if (user.mfa_enabled) throw new Problem('AUTH_MFA_REQUIRED');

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
      const { rows } = await sql<{ until: Date | null }>`
        SELECT auth_record_failure(${user.id}) AS until`.execute(trx);
      const until = rows[0]?.until;
      if (!until) return;
      await writeAudit(trx, { ...entry, action: 'auth.locked' });
      await queueEmail(trx, this.#box, {
        userId: user.id,
        template: 'account_locked',
        data: { until: until.toISOString() },
      });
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
        data: { link: this.#link('new-password', token) },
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

  async invite(
    admin: Identity,
    person: { email: string; fullName: string; roles: Role[] },
    address: string | undefined,
  ): Promise<string> {
    const { token, hash } = newToken();
    const id = newId();
    try {
      await this.#database.as(admin, async (trx) => {
        await sql`SELECT auth_invite_user(${id}, ${person.email}, ${person.fullName},
          ${person.roles}, ${newId()}, ${hash})`.execute(trx);
        await queueEmail(trx, this.#box, {
          userId: id,
          template: 'invitation',
          data: { link: this.#link('invitation', token) },
        });
        await writeAudit(trx, {
          action: 'users.invited',
          actorId: admin.userId,
          target: { type: 'user', id },
          detail: { roles: person.roles },
          address,
        });
      });
    } catch (error) {
      if (!isTakenEmail(error)) throw error;
      throw new Problem('VALIDATION_FAILED', {
        errors: [{ field: 'body.email', message: 'This address already has an account' }],
      });
    }
    return id;
  }

  /** After `#`, so the token never reaches a server log or another site. */
  #link(page: string, token: string): string {
    return `${this.#appOrigin}/${page}#${token}`;
  }
}

const isTakenEmail = (error: unknown): boolean =>
  error instanceof Error && 'constraint' in error && error.constraint === 'users_email_key';
