/**
 * server/src/infra/configuration
 * Responsibility: Environment variable validation, fail-fast production checks,
 * and typed runtime configuration.
 */
import { z } from 'zod';

const DEV_JWT_SECRET = 'ppdk-dev-secret-change-in-production';
const DEV_JWT_REFRESH_SECRET = 'ppdk-dev-refresh-secret-change-in-production';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  TRUST_PROXY: z.string().optional().default(''),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://postgres:postgres@localhost:5432/mindspark'),
  DIRECT_URL: z.string().optional().default(''),
  APP_TIMEZONE: z.string().min(1).default('Asia/Kuala_Lumpur'),
  JWT_SECRET: z.string().min(8).default(DEV_JWT_SECRET),
  JWT_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(8).default(DEV_JWT_REFRESH_SECRET),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:3000'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RECOVERY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  SEARCH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  PDF_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  TELEMETRY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(180),
  UPLOAD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_MAX_KEYS: z.coerce.number().int().min(100).max(100_000).default(5000),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  OAUTH_HANDOFF_TTL_MS: z.coerce.number().int().min(30_000).max(600_000).default(120_000),
  BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(14).default(10),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(500).max(15_000).default(3000),
  SMTP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(10_000),
  SMTP_CIRCUIT_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(20).default(3),
  SMTP_CIRCUIT_COOLDOWN_MS: z.coerce.number().int().min(5000).max(600_000).default(60_000),
  PDF_SUMMARY_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(3),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  APPLE_CLIENT_ID: z.string().optional().default(''),
  APPLE_TEAM_ID: z.string().optional().default(''),
  APPLE_KEY_ID: z.string().optional().default(''),
  APPLE_PRIVATE_KEY: z.string().optional().default(''),
  APPLE_REDIRECT_URI: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('MindSpark <mindspark.usm.support@gmail.com>'),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_ANON_KEY: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  SUPABASE_STORAGE_BUCKET: z.string().optional().default('mindspark-lesson-assets'),
  ASSET_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
  FIELD_ENCRYPTION_KEY: z.string().optional().default(''),
  FIELD_ENCRYPTION_PREVIOUS_KEYS: z.string().optional().default(''),
});

export type AppConfig = z.infer<typeof envSchema>;

export const APP_LIMITS = {
  DEFAULT_PAGE_SIZE: 25,
  MAX_PAGE_SIZE: 100,
  DEFAULT_AUDIT_LOG_LIMIT: 50,
  MAX_AUDIT_LOG_LIMIT: 200,
  MAX_SEARCH_QUERY_LENGTH: 100,
  DEFAULT_SEARCH_LIMIT: 6,
  MAX_SEARCH_LIMIT: 20,
} as const;

/**
 * Normalizes a Vercel hostname or full origin URL into a scheme-prefixed origin
 * without trailing slashes (avoids bare hostnames and double `https://https://`).
 */
export function normalizeHttpsOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

/**
 * Returns normalized `https://` origins derived from Vercel deployment environment variables.
 */
export function getVercelAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]
    .map((host) => normalizeHttpsOrigin(host))
    .filter((origin): origin is string => Boolean(origin));
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);

  // Derive Vercel origin automatically when deployed without an explicit CLIENT_ORIGIN
  if (parsed.NODE_ENV === 'production' && !env.CLIENT_ORIGIN) {
    const previewOrigin =
      env.VERCEL_ENV === 'preview'
        ? (normalizeHttpsOrigin(env.VERCEL_BRANCH_URL) ?? normalizeHttpsOrigin(env.VERCEL_URL))
        : null;
    const derivedOrigin =
      previewOrigin ??
      normalizeHttpsOrigin(env.VERCEL_PROJECT_PRODUCTION_URL) ??
      normalizeHttpsOrigin(env.VERCEL_URL);
    if (derivedOrigin) {
      parsed.CLIENT_ORIGIN = derivedOrigin;
    }
  } else if (parsed.CLIENT_ORIGIN) {
    parsed.CLIENT_ORIGIN = normalizeHttpsOrigin(parsed.CLIENT_ORIGIN) ?? parsed.CLIENT_ORIGIN;
  }

  if (parsed.NODE_ENV === 'production' && !env.CORS_ORIGIN && parsed.CLIENT_ORIGIN) {
    parsed.CORS_ORIGIN = parsed.CLIENT_ORIGIN;
  }

  if (!parsed.APPLE_REDIRECT_URI && parsed.CLIENT_ORIGIN) {
    parsed.APPLE_REDIRECT_URI = `${parsed.CLIENT_ORIGIN.replace(/\/+$/, '')}/api/auth/apple/callback`;
  }

  if (parsed.NODE_ENV === 'production') {
    const errors: string[] = [];

    if (
      !parsed.DATABASE_URL.startsWith('postgres://') &&
      !parsed.DATABASE_URL.startsWith('postgresql://')
    ) {
      errors.push('DATABASE_URL must be a valid PostgreSQL connection string in production.');
    }
    if (parsed.JWT_SECRET === DEV_JWT_SECRET || parsed.JWT_SECRET.length < 32) {
      errors.push('JWT_SECRET must be set to a strong secret (>= 32 characters) in production.');
    }
    if (
      parsed.JWT_REFRESH_SECRET === DEV_JWT_REFRESH_SECRET ||
      parsed.JWT_REFRESH_SECRET.length < 32
    ) {
      errors.push(
        'JWT_REFRESH_SECRET must be set to a strong secret (>= 32 characters) in production.',
      );
    }
    if (parsed.JWT_SECRET === parsed.JWT_REFRESH_SECRET) {
      errors.push('JWT_SECRET and JWT_REFRESH_SECRET must be distinct values in production.');
    }
    if (parsed.SUPABASE_URL) {
      let validSupabaseUrl = false;
      try {
        const parsedUrl = new URL(parsed.SUPABASE_URL);
        validSupabaseUrl = parsedUrl.protocol === 'https:';
      } catch {
        validSupabaseUrl = false;
      }
      if (!validSupabaseUrl) {
        errors.push('SUPABASE_URL must be a valid https:// URL in production.');
      }
    }

    if (errors.length > 0) {
      throw new Error(`Invalid production environment configuration:\n- ${errors.join('\n- ')}`);
    }
  }

  return parsed;
}

export const config: AppConfig = loadConfig();
