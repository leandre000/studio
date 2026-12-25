import { Controller, Inject, Req, Res } from '@nestjs/common';
import { PRIVACY_NOTICE_VERSION, ROLES, THEMES } from '@studio/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Database } from '../database.ts';
import { Endpoint, type RateLimit } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { newId } from '../ids.ts';
import { Problem } from '../problem.ts';
import { callerOf } from '../request-context.ts';
import { IdentityService, type Origin } from './identity.service.ts';
import { PeopleService } from './people.service.ts';
import { newPassword } from './passwords.ts';
import { clearSessionToken, setSessionToken } from './tokens.ts';

/** Sized for a class of 60 and its staff behind one address (NFR-SEC-006). */
const PER_ADDRESS: RateLimit = { by: 'address', limit: 300, windowSeconds: 15 * 60 };

/** The browser may keep the cookie this long. The server ends sessions sooner. */
export const COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const email = z.email('Type an address like name@example.org').max(254);
const token = z.string().length(43);

const signIn = z.strictObject({ email, password: z.string().min(1).max(256) });
const forgot = z.strictObject({ email });
const linkOnly = z.strictObject({ token });
const choosePassword = z.strictObject({ token, password: newPassword });
const changeEmail = z.strictObject({ email, password: z.string().min(1).max(256) });
const privacyNotice = z.strictObject({ version: z.literal(PRIVACY_NOTICE_VERSION) });
const sessionId = z.strictObject({ id: z.uuid() });

const invitation = z.object({
  email: z.string(),
  fullName: z.string(),
  invitedBy: z.string().nullable(),
  expiresAt: z.iso.datetime(),
});
const currentSession = z.object({
  user: z.object({ id: z.uuid(), email: z.string(), fullName: z.string() }),
  roles: z.array(z.enum(ROLES)),
  /** Send it back as `X-CSRF-Token` with every change. */
  csrfToken: z.string(),
  /** What is left of signing in: enter a code, or set up two-step sign-in first. */
  mfa: z.enum(['done', 'verify', 'set_up']),
  /** Whether the current privacy notice has been accepted. */
  privacyAccepted: z.boolean(),
  mfaEnabled: z.boolean(),
  appearance: z.object({
    theme: z.enum(THEMES),
    calmMode: z.boolean(),
    reduceEffects: z.boolean(),
    dataSaver: z.boolean(),
    pulse: z.boolean(),
    sound: z.boolean(),
    haptics: z.boolean(),
  }),
});
const sessionList = z.object({
  sessions: z.array(
    z.object({
      id: z.uuid(),
      current: z.boolean(),
      userAgent: z.string().nullable(),
      createdAt: z.iso.datetime(),
      lastSeenAt: z.iso.datetime(),
    }),
  ),
});

const originOf = (request: Request): Origin => ({
  address: request.ip,
  userAgent: request.get('user-agent'),
});

@Controller()
export class AuthController {
  readonly #identity: IdentityService;
  readonly #people: PeopleService;
  readonly #database: Database;

  constructor(
    @Inject(IdentityService) identity: IdentityService,
    @Inject(PeopleService) people: PeopleService,
    @Inject(Database) database: Database,
  ) {
    this.#identity = identity;
    this.#people = people;
    this.#database = database;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/login',
    summary: 'Sign in with an email and password',
    access: 'public',
    body: signIn,
    rateLimits: [{ by: 'email', limit: 10, windowSeconds: 15 * 60 }, PER_ADDRESS],
    errors: ['AUTH_REQUIRED'],
  })
  async login(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const input = inputOf(request, 'body', signIn);
    const session = await this.#identity.signIn(input.email, input.password, originOf(request));
    await this.#replaceSession(request, response, session);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/logout',
    summary: 'Sign out here',
    access: 'signed-in',
    beforeMfa: true,
  })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const { identity, session } = callerOf(request);
    await this.#identity.endSession(identity, session.id, request.ip);
    clearSessionToken(response);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/password/forgot',
    summary: 'Ask for a reset link. The answer is the same whether or not there is an account',
    access: 'public',
    body: forgot,
    rateLimits: [{ by: 'email', limit: 5, windowSeconds: 60 * 60 }, PER_ADDRESS],
  })
  async forgot(@Req() request: Request): Promise<void> {
    await this.#identity.startReset(inputOf(request, 'body', forgot).email, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/password/reset',
    summary: 'Choose a new password from a reset link. Signs out everywhere else',
    access: 'public',
    body: choosePassword,
    rateLimits: [PER_ADDRESS],
    errors: ['NOT_FOUND'],
  })
  async reset(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const input = inputOf(request, 'body', choosePassword);
    const session = await this.#identity.finishReset(
      input.token,
      input.password,
      originOf(request),
    );
    await this.#replaceSession(request, response, session);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/invitations/find',
    summary: 'Who an invitation link is for',
    access: 'public',
    body: linkOnly,
    response: invitation,
    rateLimits: [PER_ADDRESS],
    errors: ['NOT_FOUND'],
  })
  async findInvitation(@Req() request: Request): Promise<z.infer<typeof invitation>> {
    return this.#identity.findInvitation(inputOf(request, 'body', linkOnly).token);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/invitations/accept',
    summary: 'Choose a password from an invitation. This also verifies the email address',
    access: 'public',
    body: choosePassword,
    rateLimits: [PER_ADDRESS],
    errors: ['NOT_FOUND'],
  })
  async acceptInvitation(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const input = inputOf(request, 'body', choosePassword);
    const session = await this.#identity.acceptInvitation(
      input.token,
      input.password,
      originOf(request),
    );
    await this.#replaceSession(request, response, session);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/auth/session',
    summary: 'Who is signed in, and the token that changes need',
    access: 'signed-in',
    beforeMfa: true,
    response: currentSession,
  })
  async session(@Req() request: Request): Promise<z.infer<typeof currentSession>> {
    const { identity, session, mfa } = callerOf(request);
    const row = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('users')
        .leftJoin('consents', (join) =>
          join
            .onRef('consents.user_id', '=', 'users.id')
            .on('kind', '=', 'privacy_notice')
            .on('document_version', '=', PRIVACY_NOTICE_VERSION),
        )
        .leftJoin('user_prefs', 'user_prefs.user_id', 'users.id')
        .select(['users.id', 'email', 'full_name', 'mfa_enabled', 'accepted_at'])
        .select(['theme', 'calm_mode', 'reduce_effects', 'data_saver', 'pulse_opt_in'])
        .select(['sound', 'haptics'])
        .where('users.id', '=', identity.userId)
        .executeTakeFirstOrThrow(),
    );
    return {
      user: { id: row.id, email: row.email, fullName: row.full_name },
      roles: identity.roles,
      csrfToken: session.csrfToken,
      mfa,
      privacyAccepted: row.accepted_at !== null,
      mfaEnabled: row.mfa_enabled,
      // Nobody has a row until they change something.
      appearance: {
        theme: THEMES.find((theme) => theme === row.theme) ?? 'system',
        calmMode: row.calm_mode ?? false,
        reduceEffects: row.reduce_effects ?? false,
        dataSaver: row.data_saver ?? false,
        pulse: row.pulse_opt_in ?? false,
        sound: row.sound ?? false,
        haptics: row.haptics ?? false,
      },
    };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/privacy/accept',
    summary: 'Accept the privacy notice, naming the version that was shown',
    access: 'signed-in',
    body: privacyNotice,
  })
  async acceptPrivacy(@Req() request: Request): Promise<void> {
    const { version } = inputOf(request, 'body', privacyNotice);
    const { identity } = callerOf(request);
    await this.#database.as(identity, (trx) =>
      trx
        .insertInto('consents')
        .values({
          id: newId(),
          user_id: identity.userId,
          kind: 'privacy_notice',
          document_version: version,
        })
        .onConflict((conflict) => conflict.doNothing())
        .execute(),
    );
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/auth/sessions',
    summary: 'Where you are signed in',
    access: 'signed-in',
    response: sessionList,
  })
  async sessions(@Req() request: Request): Promise<z.infer<typeof sessionList>> {
    const { identity, session: current } = callerOf(request);
    const rows = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('sessions')
        .select(['id', 'user_agent', 'created_at', 'last_seen_at'])
        .where('user_id', '=', identity.userId)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', new Date())
        .orderBy('last_seen_at', 'desc')
        .execute(),
    );
    return {
      sessions: rows.map((row) => ({
        id: row.id,
        current: row.id === current.id,
        userAgent: row.user_agent,
        createdAt: row.created_at.toISOString(),
        lastSeenAt: row.last_seen_at.toISOString(),
      })),
    };
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/auth/sessions',
    summary: 'Sign out everywhere else',
    access: 'signed-in',
  })
  async endOtherSessions(@Req() request: Request): Promise<void> {
    const { identity, session } = callerOf(request);
    await this.#identity.endOtherSessions(identity, session.id, request.ip);
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/auth/sessions/:id',
    summary: 'Sign out somewhere else',
    access: 'signed-in',
    params: sessionId,
    errors: ['NOT_FOUND'],
  })
  async endSession(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', sessionId);
    const ended = await this.#identity.endSession(callerOf(request).identity, id, request.ip);
    if (!ended) throw new Problem('NOT_FOUND');
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/email/change',
    summary: 'Ask to use another email address. A link goes to the new one',
    access: 'signed-in',
    body: changeEmail,
    rateLimits: [{ by: 'account', limit: 5, windowSeconds: 60 * 60 }],
  })
  async changeEmail(@Req() request: Request): Promise<void> {
    const input = inputOf(request, 'body', changeEmail);
    const { identity } = callerOf(request);
    await this.#identity.checkOwnPassword(identity, input.password, request.ip);
    await this.#people.changeOwnEmail(identity, input.email, request.ip);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/email/verify',
    summary: 'Confirm a changed email address',
    access: 'public',
    body: linkOnly,
    rateLimits: [PER_ADDRESS],
    errors: ['NOT_FOUND'],
  })
  async verifyEmail(@Req() request: Request): Promise<void> {
    await this.#people.finishEmailChange(inputOf(request, 'body', linkOnly).token, request.ip);
  }

  /** Always a new token, so one planted before sign-in is worth nothing. */
  async #replaceSession(request: Request, response: Response, token: string): Promise<void> {
    const previous = callerOf(request, 'optional');
    if (previous) {
      await this.#identity.endSession(previous.identity, previous.session.id, request.ip);
    }
    setSessionToken(response, token, COOKIE_MAX_AGE_MS);
  }
}
