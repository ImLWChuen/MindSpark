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
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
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
  SMTP_FROM: z.string().optional().default('MindSpark <no-reply@mindspark.local>'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);

  // Derive Vercel origin automatically when deployed without an explicit CLIENT_ORIGIN
  if (parsed.NODE_ENV === 'production' && !env.CLIENT_ORIGIN && env.VERCEL_PROJECT_PRODUCTION_URL) {
    parsed.CLIENT_ORIGIN = `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  } else if (parsed.NODE_ENV === 'production' && !env.CLIENT_ORIGIN && env.VERCEL_URL) {
    parsed.CLIENT_ORIGIN = `https://${env.VERCEL_URL}`;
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
