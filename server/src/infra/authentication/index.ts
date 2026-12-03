/**
 * server/src/infra/authentication
 * Responsibility: JWT issuance/verification, bcrypt password hashing, OAuth token verification,
 * reset token hashing, and login/recovery rate limiting.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { NextFunction, Request, Response } from 'express';
import type { AuthTokenPayload } from '@shared/types/auth.types.js';
import { config } from '../configuration/index.js';
import { TooManyRequestsError, UnauthorizedError } from '../error_handling/index.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthTokenPayload;
  }
}

export interface LinkTokenPayload {
  provider: 'google' | 'apple';
  sub: string;
  email: string;
}

export interface ConsentTokenPayload {
  provider: 'google' | 'apple';
  sub: string;
  email: string;
  fullName: string;
}

export function signConsentToken(payload: ConsentTokenPayload): string {
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: '15m' });
}

export function verifyConsentToken(token: string): ConsentTokenPayload {
  try {
    return jwt.verify(token, config.JWT_SECRET) as ConsentTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired consent token');
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function sha256Token(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateInternalUsername(email: string): string {
  const base = email
    .split('@')[0]
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, 24);
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${base || 'educator'}_${suffix}`;
}

export function signAccessToken(payload: Omit<AuthTokenPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function signRefreshToken(payload: Omit<AuthTokenPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  try {
    return jwt.verify(token, config.JWT_SECRET) as AuthTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

export function verifyRefreshToken(token: string): AuthTokenPayload {
  try {
    return jwt.verify(token, config.JWT_REFRESH_SECRET) as AuthTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }
}

export function signLinkToken(payload: LinkTokenPayload): string {
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: '10m' });
}

export function verifyLinkToken(token: string): LinkTokenPayload {
  try {
    return jwt.verify(token, config.JWT_SECRET) as LinkTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired account linking token');
  }
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientId = config.GOOGLE_CLIENT_ID,
): Promise<{ sub: string; email: string; fullName: string }> {
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email) {
    throw new UnauthorizedError('Invalid Google ID token payload');
  }
  return {
    sub: payload.sub,
    email: payload.email,
    fullName: payload.name ?? payload.email.split('@')[0],
  };
}

const appleJWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

export async function verifyAppleIdToken(
  idToken: string,
  clientId = config.APPLE_CLIENT_ID,
): Promise<{ sub: string; email?: string }> {
  const { payload } = await jwtVerify(idToken, appleJWKS, {
    issuer: 'https://appleid.apple.com',
    audience: clientId,
  });
  if (!payload.sub) {
    throw new UnauthorizedError('Invalid Apple ID token payload');
  }
  return {
    sub: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedError('Missing or invalid Authorization header'));
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    req.user = verifyAccessToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

const loginAttempts = new Map<string, number[]>();
const recoveryAttempts = new Map<string, number[]>();

export function resetLoginRateLimiter(): void {
  loginAttempts.clear();
  recoveryAttempts.clear();
}

export function loginRateLimiter(maxRequests = config.LOGIN_RATE_LIMIT_MAX) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const windowStart = now - config.LOGIN_RATE_LIMIT_WINDOW_MS;
    const recent = (loginAttempts.get(key) ?? []).filter((ts) => ts > windowStart);

    if (recent.length >= maxRequests) {
      next(new TooManyRequestsError('Too many login attempts. Please wait before retrying.'));
      return;
    }

    recent.push(now);
    loginAttempts.set(key, recent);
    next();
  };
}

export function recoveryRateLimiter(maxRequests = config.RECOVERY_RATE_LIMIT_MAX) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const windowStart = now - config.LOGIN_RATE_LIMIT_WINDOW_MS;
    const recent = (recoveryAttempts.get(key) ?? []).filter((ts) => ts > windowStart);

    if (recent.length >= maxRequests) {
      next(
        new TooManyRequestsError('Too many password recovery requests. Please try again later.'),
      );
      return;
    }

    recent.push(now);
    recoveryAttempts.set(key, recent);
    next();
  };
}
