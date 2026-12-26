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
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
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
});

export type AppConfig = z.infer<typeof envSchema>;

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

    if (errors.length > 0) {
      throw new Error(`Invalid production environment configuration:\n- ${errors.join('\n- ')}`);
    }
  }

  return parsed;
}

export const config: AppConfig = loadConfig();
