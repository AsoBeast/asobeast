import { CronExpressionParser } from 'cron-parser';
import { z } from 'zod';
import {
  DEFAULT_OCR_LANGUAGES,
  OCR_LANGUAGES,
} from '../screenshots/ocr-languages';
import { assertAppleAdsConfiguration } from './apple-ads-config';
import { assertStoreConnectConfiguration } from './store-connect-config';
import { assertProductionSafety } from './production-safety';
import { assertSmtpDkimConfiguration } from './smtp-dkim-config';
import { TrustedProxyHops } from './trusted-proxy';

const DEFAULT_ORIGIN_WITH_ADDRESS = /^http:\/\/localhost:(?!\d+$).*:\d+$/;

const builtFromPortAddress = (origin: string): boolean =>
  DEFAULT_ORIGIN_WITH_ADDRESS.test(origin);

/**
 * Typed environment configuration.
 *
 * The app refuses to boot on invalid config: `ConfigModule.forRoot` runs
 * `validate` (see app.module.ts) which calls `EnvSchema.parse`, so a bad value
 * (for example `PORT=abc`) throws a clear error at startup. Numbers are coerced
 * from their string env representation.
 */
const blankAsUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : undefined;

const optionalText = z.preprocess(blankAsUndefined, z.string().optional());

const carriesNoCredentials = (value: string): boolean => {
  const url = URL.parse(value);
  return url === null || (url.username === '' && url.password === '');
};

const hasDecodableProxyCredentials = (value: string): boolean => {
  const url = URL.parse(value);
  if (url === null) return true;
  try {
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
    return true;
  } catch {
    return false;
  }
};

const hasUserNameForPassword = (value: string): boolean => {
  const url = URL.parse(value);
  return url === null || url.password === '' || url.username !== '';
};

const isCronPattern = (value: string): boolean => {
  try {
    CronExpressionParser.parse(value, { tz: 'UTC' });
    return true;
  } catch {
    return false;
  }
};

const cronPattern = (fallback: string) =>
  z
    .string()
    .min(1)
    .refine(isCronPattern, 'is not a cron pattern')
    .default(fallback);

const optionalCronPattern = (fallback: string) =>
  z
    .string()
    .refine(
      (value) => value === '' || isCronPattern(value),
      'is not a cron pattern',
    )
    .default(fallback);

const statementTimeout = (fallbackMs: number) =>
  z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().min(0).max(2_147_483_647).default(fallbackMs),
  );

export const OPENAI_BASE_URL_SCHEMA = z
  .url({
    protocol: /^https?$/,
    error:
      'OPENAI_BASE_URL must be the http or https address of an OpenAI compatible API, for example https://openrouter.ai/api/v1',
  })
  .refine(
    carriesNoCredentials,
    'OPENAI_BASE_URL must not carry a user name or password. Put the key in OPENAI_API_KEY.',
  )
  .refine(
    (value) => !value.includes('#'),
    'OPENAI_BASE_URL must not carry a fragment, because the API path is appended to the address.',
  );

export const EnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://asobeast:asobeast@localhost:5433/asobeast'),
  DATABASE_POOL_MAX: z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().min(2).default(10),
  ),
  REQUEST_STATEMENT_TIMEOUT_MS: statementTimeout(20_000),
  BACKGROUND_STATEMENT_TIMEOUT_MS: statementTimeout(300_000),
  REDIS_HOST: z.string().min(1).default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6380),
  REDIS_DB: z.coerce.number().int().min(0).default(0),
  PORT: z.coerce.number().int().positive().default(4000),
  DEFAULT_COUNTRY: z.string().min(1).default('us'),
  CRON_DAILY: cronPattern('0 3 * * *'),
  CRON_SCORING: cronPattern('0 4 * * 0'),
  SCRAPE_ITUNES_RPM: z.coerce.number().int().positive().default(15),
  SCRAPE_GPLAY_RPM: z.coerce.number().int().positive().default(10),
  PROXY_PROVIDER: z.enum(['none', 'webshare']).default('none'),
  PROXY_API_URL: z.url().default('https://proxy.webshare.io/api/v2'),
  PROXY_API_KEY: optionalText,
  PROXY_USERNAME: optionalText,
  PROXY_PASSWORD: optionalText,
  PROXY_ENDPOINT_RPM: z.coerce.number().int().positive().default(15),
  PROXY_ACQUIRE_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  PROXY_WORKER_MAX_CONCURRENCY: z.coerce.number().int().positive().default(8),
  PROXY_INTERACTIVE_RESERVE: z.coerce.number().int().min(0).default(1),
  APP_STORE_PAGE_PROXY: z.preprocess(
    blankAsUndefined,
    z
      .url({
        protocol: /^https?$/,
        error:
          'APP_STORE_PAGE_PROXY must be the http or https address of a proxy',
      })
      .refine(
        hasDecodableProxyCredentials,
        'APP_STORE_PAGE_PROXY must have a valid percent-encoded user name or password',
      )
      .refine(
        hasUserNameForPassword,
        'APP_STORE_PAGE_PROXY must carry a user name when it carries a password',
      )
      .optional(),
  ),
  PROXY_RESIDENTIAL_URL: optionalText,
  PROXY_RESIDENTIAL_USERNAME: optionalText,
  PROXY_RESIDENTIAL_PASSWORD: optionalText,
  PROXY_RESIDENTIAL_MONTHLY_CAP_USD: z.coerce.number().min(0).default(0),
  PROXY_RESIDENTIAL_COST_PER_GB: z.coerce.number().min(0).default(3),
  PROXY_RESIDENTIAL_MB_PER_REQUEST: z.coerce.number().min(0).default(1.2),
  CRON_PROXY_SYNC: cronPattern('0 2 * * *'),
  CRON_STORE_CANARY: optionalCronPattern('0 2,8,14,20 * * *'),
  STORE_STATUS_URL: optionalText,
  CRON_STORE_STATUS: optionalCronPattern('17 * * * *'),
  SIGNUP_CAPACITY_MAX_UTILIZATION: z.coerce.number().min(0).max(1).default(0),
  ALERT_RANK_DROP_THRESHOLD: z.coerce.number().int().positive().default(5),
  ALERT_REVIEW_SCORE_MAX: z.coerce.number().int().min(1).max(4).default(2),
  ALERT_DELIVERY: z.enum(['batched', 'instant']).default('batched'),
  ALERT_DEADLINE_HOURS: z.preprocess(
    blankAsUndefined,
    z.coerce.number().min(0).max(24).default(4),
  ),
  WEBHOOK_ALLOW_PRIVATE_TARGETS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  RETENTION_ALERT_EVENTS_DAYS: z.coerce.number().int().min(0).default(30),
  RETENTION_RANKINGS_DAYS: z.coerce.number().int().min(0).default(365),
  RETENTION_SERP_DAYS: z.coerce.number().int().min(0).default(90),
  RETENTION_SERP_DEEP_DAYS: z.coerce.number().int().min(0).default(30),
  RETENTION_SHELF_DAYS: z.coerce.number().int().min(0).default(365),
  RETENTION_SNAPSHOTS_DAYS: z.coerce.number().int().min(0).default(180),
  RETENTION_CATEGORY_RANKS_DAYS: z.coerce.number().int().min(0).default(365),
  RETENTION_CHARTS_DAYS: z.coerce.number().int().min(0).default(365),
  RETENTION_CHANGE_EVENTS_DAYS: z.coerce.number().int().min(0).default(0),
  RETENTION_DELIVERIES_DAYS: z.coerce.number().int().min(0).default(30),
  RETENTION_AUDIT_SCORES_DAYS: z.coerce.number().int().min(0).default(0),
  RETENTION_ACTIONS_DAYS: z.coerce.number().int().min(0).default(180),
  RETENTION_AI_CALLS_DAYS: z.coerce.number().int().min(0).default(400),
  RETENTION_STORE_REPORTS_DAYS: z.coerce.number().int().min(0).default(35),
  RETENTION_BILLING_EVENTS_DAYS: z.coerce.number().int().min(0).default(90),
  RETENTION_KEYWORD_INSPECTIONS_DAYS: z.coerce
    .number()
    .int()
    .min(0)
    .default(180),
  ACTIONS_MAX_OPEN_PER_APP: z.coerce.number().int().positive().default(20),
  ACTIONS_SNOOZE_MAX_DAYS: z.coerce.number().int().positive().default(90),
  ALERT_ACTIONS_MIN_PRIORITY: z
    .enum(['critical', 'high', 'medium', 'low'])
    .default('high'),
  WEB_PUBLIC_URL: z.preprocess(
    blankAsUndefined,
    z
      .string()
      .refine((origin) => !builtFromPortAddress(origin), {
        error:
          'WEB_PUBLIC_URL is not an origin that parses. When WEB_PUBLIC_URL is not set, the Compose stacks build it from ASOBEAST_PORT, which then holds an address where a port number such as 3001 belongs. Set ASOBEAST_PORT to the port alone, or set WEB_PUBLIC_URL to the origin the web app is served from',
        abort: true,
      })
      .pipe(
        z.url({
          protocol: /^https?$/,
          error:
            'WEB_PUBLIC_URL must be the http or https origin the web app is served from, for example https://aso.example.com',
        }),
      )
      .optional(),
  ),
  CRON_RETENTION: cronPattern('0 5 * * *'),
  CRON_DIGEST: cronPattern('0 8 * * 1'),
  CRON_AUDIT: cronPattern('0 6 * * *'),
  CRON_LOCALIZATION_SWEEP: optionalCronPattern('0 7 * * 1'),
  CRON_DISCOVERY: optionalCronPattern('30 7 * * 1'),
  CRON_STORE_INDEX: optionalCronPattern('30 0 * * *'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_DKIM_DOMAIN: optionalText,
  SMTP_DKIM_SELECTOR: optionalText,
  SMTP_DKIM_PRIVATE_KEY_PATH: optionalText,
  OPENAI_API_KEY: optionalText,
  OPENAI_BASE_URL: z.preprocess(
    blankAsUndefined,
    OPENAI_BASE_URL_SCHEMA.optional(),
  ),
  AI_MODEL: z.preprocess(
    blankAsUndefined,
    z.string().min(1).default('gpt-5.6-luna'),
  ),
  AI_MODEL_FROM_ENV: z.boolean().default(false),
  AI_MAX_OUTPUT_TOKENS: z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().min(1024).default(16_384),
  ),
  AI_CALLS_PER_MONTH: z.preprocess(
    (value) =>
      typeof value === 'number' ||
      (typeof value === 'string' && value.trim().length > 0)
        ? String(value).trim()
        : null,
    z.coerce.number().int().min(0).nullable(),
  ),
  SCREENSHOT_OCR: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  SCREENSHOT_OCR_LANGUAGES: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim().length > 0
        ? value
            .split(',')
            .map((language) => language.trim())
            .filter((language) => language.length > 0)
        : undefined,
    z.array(z.enum(OCR_LANGUAGES)).min(1).default(DEFAULT_OCR_LANGUAGES),
  ),
  BULL_BOARD_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  API_DOCS: z.enum(['owner', 'public', 'off']).default('owner'),
  METRICS_CACHE_SECONDS: z.coerce.number().int().min(0).default(30),
  BACKUP_MAX_AGE_HOURS: z.coerce.number().int().min(0).default(0),
  DISK_BUDGET_BYTES: z.coerce.number().int().min(0).default(0),
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  AUTH_SESSION_DAYS: z.coerce.number().int().positive().default(7),
  AUTH_ALLOW_REGISTRATION: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  AUTH_REGISTRATION_WORKSPACE: z.enum(['own', 'shared']).default('own'),
  SIGNUPS_PER_VISITOR_PER_HOUR: z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().min(0).default(10),
  ),
  AUTH_COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  STRIPE_SECRET_KEY: optionalText,
  STRIPE_PUBLISHABLE_KEY: optionalText,
  STRIPE_WEBHOOK_SECRET: optionalText,
  STRIPE_PORTAL_RETURN_URL: optionalText,
  STRIPE_TAX_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  STRIPE_MANAGED_PAYMENTS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  STRIPE_PRICE_INDIE_MONTHLY: optionalText,
  STRIPE_PRICE_INDIE_YEARLY: optionalText,
  STRIPE_PRICE_ULTIMATE_MONTHLY: optionalText,
  STRIPE_PRICE_ULTIMATE_YEARLY: optionalText,
  CRON_BILLING_RECONCILE: cronPattern('0 7 * * *'),
  CRON_TRIAL_NOTICES: cronPattern('0 * * * *'),
  BILLING_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  TRIAL_DAYS: z.coerce.number().int().min(0).default(7),
  TRUST_PROXY: TrustedProxyHops,
  ACCOUNT_DELETION_GRACE_DAYS: z.coerce.number().int().min(1).default(7),
  ERROR_TRACKING_DSN: optionalText,
  APPLE_ADS_CLIENT_ID: optionalText,
  APPLE_ADS_TEAM_ID: optionalText,
  APPLE_ADS_KEY_ID: optionalText,
  APPLE_ADS_PRIVATE_KEY_PATH: optionalText,
  APPLE_ADS_AD_ACCOUNT_ID: optionalText,
  CRON_APPLE_POPULARITY: cronPattern('0 9 * * 1'),
  STORE_CONNECT_ENCRYPTION_KEY: optionalText,
  STORE_CONNECT_ENCRYPTION_KEY_PREVIOUS: optionalText,
  GOOGLE_PLAY_OAUTH_CLIENT_ID: optionalText,
  GOOGLE_PLAY_OAUTH_CLIENT_SECRET: optionalText,
  GOOGLE_PLAY_OAUTH_PUBLISHED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  CRON_STORE_REPORTS: cronPattern('30 5 * * *'),
  LOG_LEVEL: z
    .enum(['error', 'warn', 'log', 'debug', 'verbose'])
    .default('debug'),
  PSEUDO_LOCALE: z.preprocess(
    blankAsUndefined,
    z.enum(['true', 'false']).optional(),
  ),
});

export type Env = z.infer<typeof EnvSchema>;

/** Used as the `validate` hook in `ConfigModule.forRoot`. */
export function validateEnv(config: Record<string, unknown>): Env {
  if ('AUTH_ENABLED' in config) {
    throw new Error(
      'AUTH_ENABLED is no longer supported. Authentication is always enabled. Delete AUTH_ENABLED from your environment and set AUTH_SECRET.',
    );
  }
  const env = EnvSchema.parse({
    ...config,
    AI_MODEL_FROM_ENV: blankAsUndefined(config.AI_MODEL) !== undefined,
  });
  assertProductionSafety(env);
  assertAppleAdsConfiguration(env);
  assertSmtpDkimConfiguration(env);
  assertStoreConnectConfiguration(env);
  return env;
}
