/**
 * server/src/infra/authentication
 * Responsibility: JWT issuance/verification, bcrypt password hashing, and login rate limiting.
 */
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { AuthTokenPayload } from '@shared/types/auth.types.js';
import { config } from '../configuration/index.js';
import { TooManyRequestsError, UnauthorizedError } from '../error_handling/index.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthTokenPayload;
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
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

export function resetLoginRateLimiter(): void {
  loginAttempts.clear();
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
