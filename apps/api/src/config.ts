import { z } from 'zod';

const flag = z.stringbool({ truthy: ['true'], falsy: ['false'] });

/** Hosts store a setting that was left out as an empty one. */
const optionalText = z
  .string()
  .optional()
  .transform((text) => text?.trim() || undefined);

const origin = z.url({ protocol: /^https?$/ }).refine((url) => new URL(url).origin === url, {
  error: 'Use the origin only, such as https://studio.example, with no path or final slash',
});

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Free database plans allow very few connections (TDB 4.7). */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(5),
  /** The web app's address, which links in emails open. Changes must come from it. */
  APP_ORIGIN: origin,
  /** More addresses of the same web app, with commas between them. */
  OTHER_ORIGINS: optionalText
    .transform((text) => text?.split(',').map((part) => part.trim()) ?? [])
    .pipe(z.array(origin)),
  /**
   * Keys for values encrypted in the database, as `name:key,name:key` with 32-byte
   * base64 keys. The first encrypts; the rest only read older values. A key with no name is
   * called `main`.
   */
  ENCRYPTION_KEYS: z.string().transform((text, context) =>
    text.split(',').map((pair) => {
      // A host can make a random key, but not give it a name.
      const [name = '', key = ''] = pair.includes(':') ? pair.split(':') : ['main', pair];
      const bytes = Buffer.from(key, 'base64');
      if (!/^\w{1,20}$/.test(name) || bytes.length !== 32) {
        context.addIssue('Each one must be a name, a colon and 32 bytes in base64');
      }
      return [name, bytes] as const;
    }),
  ),
  /** Emails wait in the queue until there is one of these. Brevo also needs EMAIL_FROM. */
  BREVO_API_KEY: optionalText,
  RESEND_API_KEY: optionalText,
  /** Resend's own test address reaches only the owner of the Resend account. */
  EMAIL_FROM: z.string().default('RCIL Learning Studio <onboarding@resend.dev>'),
  /** Who is invited when the API starts and there is no administrator yet. */
  FIRST_ADMIN_EMAIL: optionalText.pipe(z.email().optional()),
  FIRST_ADMIN_NAME: z.string().min(1).default('Administrator'),
  /** File storage that speaks the S3 protocol. Without it, nobody can upload evidence. */
  STORAGE_ENDPOINT: optionalText.pipe(z.url({ protocol: /^https?$/ }).optional()),
  STORAGE_REGION: z.string().default('auto'),
  STORAGE_BUCKET: z.string().default('uploads'),
  STORAGE_ACCESS_KEY_ID: optionalText,
  STORAGE_SECRET_ACCESS_KEY: optionalText,
  /** Our own malware scanner, as `host` or `host:port`. */
  CLAMAV_HOST: optionalText,
  /** Allows uploads without a scanner. Never where real people's files can come in (FR-EVD-005). */
  TEST_DATA_ONLY: flag.default(false),
  /** Without a scanner, students add only photos and CSV tables (docs/decisions.md). */
  SAFE_FILES_ONLY: flag.default(false),
  /** The commit that is running, set when deploying. */
  RELEASE: optionalText,
  /** How many proxies sit in front of the API, so the client address can be trusted. */
  TRUSTED_PROXIES: z.coerce.number().int().min(0).default(0),
  /** What authenticator apps call this studio. A second one needs another name (docs/infra.md). */
  AUTHENTICATOR_NAME: z.string().min(1).default('RCIL Learning Studio'),
  LIVE_ENABLED: flag.default(false),
  CHAT_ENABLED: flag.default(false),
  // v1.x has no AI feature, so any other value stops the API from starting (FR-AIR-001).
  AI_ENABLED: z.literal('false').default('false'),
});

export type Config = z.infer<typeof schema>;

/** Reads settings once at start-up. A mistake stops the API and names every bad variable. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  // Names and reasons only. The values may be secrets.
  const problems = result.error.issues.map(
    (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(`Settings are missing or wrong:\n${problems.join('\n')}`);
}
