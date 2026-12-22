import type { ErrorCode } from '@studio/shared';

const STATUS: Record<ErrorCode, number> = {
  AI_DISABLED: 403,
  ALREADY_VERIFIED_LOCKED: 409,
  AUTH_MFA_REQUIRED: 401,
  AUTH_REQUIRED: 401,
  CONFLICT_REVISION: 409,
  FEATURE_DISABLED: 403,
  FILE_REJECTED: 422,
  FORBIDDEN: 403,
  INTERNAL: 500,
  LIVE_NOT_ACTIVE: 409,
  NOT_FOUND: 404,
  PREREQUISITE_UNMET: 409,
  RATE_LIMITED: 429,
  SHARE_NOT_CONSENTED: 403,
  VALIDATION_FAILED: 400,
};

const TITLE: Record<ErrorCode, string> = {
  AI_DISABLED: 'AI is not enabled',
  ALREADY_VERIFIED_LOCKED: 'This version is verified and locked',
  AUTH_MFA_REQUIRED: 'Two-step sign-in is needed',
  AUTH_REQUIRED: 'Please sign in',
  CONFLICT_REVISION: 'This was changed somewhere else',
  FEATURE_DISABLED: 'This feature is turned off',
  FILE_REJECTED: 'This file cannot be accepted',
  FORBIDDEN: 'You do not have access to this',
  INTERNAL: 'Something went wrong on our side',
  LIVE_NOT_ACTIVE: 'This session is not live',
  NOT_FOUND: 'We could not find that',
  PREREQUISITE_UNMET: 'Something else needs to be finished first',
  RATE_LIMITED: 'Too many tries. Please wait a moment',
  SHARE_NOT_CONSENTED: 'Sharing has not been agreed to',
  VALIDATION_FAILED: 'Some details need fixing',
};

export interface FieldError {
  /** Dotted path of the field, such as `body.email`. */
  field: string;
  message: string;
}

/** An error the caller may see. Anything else is reported as INTERNAL. */
export class Problem extends Error {
  readonly code: ErrorCode;
  readonly errors: FieldError[] | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ErrorCode,
    extra: { detail?: string; errors?: FieldError[]; retryAfterSeconds?: number } = {},
  ) {
    super(extra.detail ?? TITLE[code]);
    this.code = code;
    this.errors = extra.errors;
    this.retryAfterSeconds = extra.retryAfterSeconds;
  }

  get status(): number {
    return STATUS[this.code];
  }

  /** RFC 9457 problem details. Clients branch on `code`, never on the text. */
  toJSON(traceId: string): Record<string, unknown> {
    return {
      type: 'about:blank',
      title: TITLE[this.code],
      status: this.status,
      detail: this.message,
      code: this.code,
      traceId,
      ...(this.errors && { errors: this.errors }),
    };
  }
}
