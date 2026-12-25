import { Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Endpoint, type RateLimit } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { Problem } from '../problem.ts';
import { callerOf } from '../request-context.ts';
import { COOKIE_MAX_AGE_MS } from './auth.controller.ts';
import { IdentityService } from './identity.service.ts';
import { MfaService } from './mfa.service.ts';
import { setSessionToken } from './tokens.ts';

const PER_ACCOUNT: RateLimit = { by: 'account', limit: 10, windowSeconds: 15 * 60 };

const code = z
  .string()
  .transform((text) => text.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'Type the 6 digits from your authenticator app'));
const sixDigits = z.strictObject({ code });
const eitherCode = z.union([
  sixDigits,
  z.strictObject({ recoveryCode: z.string().min(16).max(40) }),
]);
const ownPassword = z.strictObject({ password: z.string().min(1).max(256) });
const userId = z.strictObject({ id: z.uuid() });

const setup = z.object({
  /** For typing in by hand. */
  secret: z.string(),
  /** For a QR code. */
  uri: z.string(),
});
const recovery = z.object({ recoveryCodes: z.array(z.string()) });

@Controller()
export class MfaController {
  readonly #mfa: MfaService;
  readonly #identity: IdentityService;

  constructor(
    @Inject(MfaService) mfa: MfaService,
    @Inject(IdentityService) identity: IdentityService,
  ) {
    this.#mfa = mfa;
    this.#identity = identity;
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/mfa/verify',
    summary: 'Finish signing in with a code from the app, or a recovery code',
    access: 'signed-in',
    beforeMfa: true,
    body: eitherCode,
    rateLimits: [PER_ACCOUNT],
  })
  async verify(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const given = inputOf(request, 'body', eitherCode);
    const token = await this.#mfa.pass(callerOf(request), given, request.ip);
    setSessionToken(response, token, COOKIE_MAX_AGE_MS);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/mfa/enroll',
    summary: 'Start setting up two-step sign-in',
    access: 'signed-in',
    beforeMfa: true,
    response: setup,
    rateLimits: [PER_ACCOUNT],
  })
  async enroll(@Req() request: Request): Promise<z.infer<typeof setup>> {
    return this.#mfa.begin(callerOf(request).identity);
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/mfa/confirm',
    summary: 'Turn on two-step sign-in with a first code. Returns the recovery codes, once',
    access: 'signed-in',
    beforeMfa: true,
    body: sixDigits,
    response: recovery,
    rateLimits: [PER_ACCOUNT],
  })
  async confirm(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<z.infer<typeof recovery>> {
    const input = inputOf(request, 'body', sixDigits);
    const result = await this.#mfa.confirm(callerOf(request), input.code, request.ip);
    setSessionToken(response, result.token, COOKIE_MAX_AGE_MS);
    return { recoveryCodes: result.recoveryCodes };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/auth/mfa/off',
    summary: 'Turn off your own two-step sign-in. Staff cannot',
    access: 'signed-in',
    body: ownPassword,
    rateLimits: [PER_ACCOUNT],
  })
  async off(@Req() request: Request): Promise<void> {
    const { identity } = callerOf(request);
    const { password } = inputOf(request, 'body', ownPassword);
    await this.#identity.checkOwnPassword(identity, password, request.ip);
    if (!(await this.#mfa.remove(identity, identity.userId, request.ip))) {
      throw new Problem('FORBIDDEN');
    }
  }

  @Endpoint({
    method: 'DELETE',
    path: '/api/v1/users/:id/mfa',
    summary: 'Reset two-step sign-in for someone who has lost their phone and recovery codes',
    access: 'users.manage',
    params: userId,
    errors: ['NOT_FOUND'],
  })
  async reset(@Req() request: Request): Promise<void> {
    const { id } = inputOf(request, 'params', userId);
    const { identity } = callerOf(request);
    if (id === identity.userId) {
      throw new Problem('FORBIDDEN', { detail: 'Ask another administrator to reset yours' });
    }
    if (!(await this.#mfa.remove(identity, id, request.ip))) throw new Problem('NOT_FOUND');
  }
}
