import type { ErrorCode } from '@studio/shared';

interface ProblemBody {
  code: ErrorCode;
  detail: string;
  errors?: { field: string; message: string }[];
}

/** What went wrong, in words that can be shown as they are. */
export class ApiError extends Error {
  readonly code: ErrorCode | 'UNREACHABLE';
  readonly #fields: ReadonlyMap<string, string>;

  constructor(problem?: ProblemBody) {
    super(
      problem?.detail ?? 'We could not reach the studio. Check your connection, then try again.',
    );
    this.code = problem?.code ?? 'UNREACHABLE';
    this.#fields = new Map(problem?.errors?.map(({ field, message }) => [field, message]));
  }

  field(name: string): string | undefined {
    return this.#fields.get(`body.${name}`);
  }

  /** Every problem at or below this field, such as each wrong line of a file. */
  problemsIn(name: string): string[] {
    return [...this.#fields]
      .filter(([field]) => field === `body.${name}` || field.startsWith(`body.${name}.`))
      .map(([, message]) => message);
  }

  /** The message for the form as a whole, unless a field already explains it. */
  get summary(): string | undefined {
    return this.#fields.size > 0 ? undefined : this.message;
  }
}

/** The session's own token, sent with every change to prove it came from this site. */
let csrfToken = '';
export const rememberCsrfToken = (token: string): void => {
  csrfToken = token;
};

export async function callApi<T = void>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: {
      ...(method !== 'GET' && { 'X-CSRF-Token': csrfToken }),
      ...(body && { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body && { body: JSON.stringify(body) }),
  }).catch(() => undefined);
  if (response?.status === 204) return undefined as T;
  // Whatever sits in front of the API may answer with a page of its own.
  const answer: unknown = await response?.json().catch(() => undefined);
  if (!response?.ok || answer === undefined) {
    const isProblem = typeof answer === 'object' && answer !== null && 'code' in answer;
    throw new ApiError(isProblem ? (answer as ProblemBody) : undefined);
  }
  return answer as T;
}
