import { z } from 'zod';

const flag = z.stringbool({ truthy: ['true'], falsy: ['false'] });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Free database plans allow very few connections (TDB 4.7). */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(5),
  /** The web app's address. State-changing requests must come from it. */
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).refine((url) => new URL(url).origin === url, {
    error: 'Use the origin only, such as https://studio.example, with no path or final slash',
  }),
  /** How many proxies sit in front of the API, so the client address can be trusted. */
  TRUSTED_PROXIES: z.coerce.number().int().min(0).default(0),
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
