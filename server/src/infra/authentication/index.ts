/**
 * server/src/infra/authentication
 * Responsibility: JWT issuance/verification, bcrypt password hashing, OIDC/OAuth token verification
 * (Google & Apple), signed OAuth state/nonce tokens, Apple client-secret JWT generation,
 * reset token hashing, and bounded login/recovery rate limiting.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import type { NextFunction, Request, Response } from 'express';
import type { ApprovalStatus } from '@shared/models/user.model.js';
import type { AuthTokenPayload, LearnerAuthTokenPayload } from '@shared/types/auth.types.js';
import { config } from '../configuration/index.js';
import {
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../error_handling/index.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthTokenPayload;
    learnerId?: string;
    learnerToken?: LearnerAuthTokenPayload;
  }
}

export interface LinkTokenPayload {
  provider: 'google' | 'apple';
  sub: string;
  email: string;
  emailVerified?: boolean;
  isPrivateEmail?: boolean;
  fullName?: string;
}

export interface ConsentTokenPayload {
  provider: 'google' | 'apple';
  sub: string;
  email: string;
  emailVerified?: boolean;
  isPrivateEmail?: boolean;
  fullName: string;
}

export interface OAuthStatePayload {
  provider: 'google' | 'apple';
  nonce: string;
  returnTo?: string;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified?: boolean;
  fullName: string;
}

export interface VerifiedAppleIdentity {
  sub: string;
  email?: string;
  emailVerified?: boolean;
  isPrivateEmail?: boolean;
}

function derivePurposeSecret(
  purpose:
    | 'oauth_state'
    | 'oauth_consent'
    | 'oauth_link'
    | 'asset_signed_url'
    | 'learner_access'
    | 'learner_refresh',
): string {
  return crypto
    .createHmac('sha256', config.JWT_SECRET)
    .update(`mindspark:${purpose}`)
    .digest('hex');
}

export interface SignedAssetPayload {
  assetId: string;
  actorId: string;
  studentId?: string;
}

export function signAssetUrlToken(
  payload: SignedAssetPayload,
  ttlSeconds = config.ASSET_URL_TTL_SECONDS,
): { token: string; expiresAt: string } {
  const clampedTtl = Math.min(Math.max(30, ttlSeconds), 900);
  const expiresAt = new Date(Date.now() + clampedTtl * 1000).toISOString();
  const token = jwt.sign(
    { ...payload, typ: 'asset_signed_url' },
    derivePurposeSecret('asset_signed_url'),
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: clampedTtl,
    },
  );
  return { token, expiresAt };
}

export function verifyAssetUrlToken(token: string): SignedAssetPayload {
  try {
    const decoded = jwt.verify(
      token,
      derivePurposeSecret('asset_signed_url'),
      JWT_VERIFY_OPTIONS,
    ) as SignedAssetPayload & { typ?: string };
    if (decoded.typ !== 'asset_signed_url' || !decoded.assetId || !decoded.actorId) {
      throw new Error('Invalid asset token');
    }
    return {
      assetId: decoded.assetId,
      actorId: decoded.actorId,
      studentId: decoded.studentId,
    };
  } catch {
    throw new UnauthorizedError('Signed asset link is invalid or has expired.');
  }
}

const JWT_ALGORITHM: jwt.Algorithm = 'HS256';
const JWT_VERIFY_OPTIONS: jwt.VerifyOptions = { algorithms: [JWT_ALGORITHM] };

export function signConsentToken(payload: ConsentTokenPayload): string {
  return jwt.sign({ ...payload, typ: 'oauth_consent' }, derivePurposeSecret('oauth_consent'), {
    algorithm: JWT_ALGORITHM,
    expiresIn: '15m',
  });
}

export function verifyConsentToken(token: string): ConsentTokenPayload {
  try {
    const decoded = jwt.verify(
      token,
      derivePurposeSecret('oauth_consent'),
      JWT_VERIFY_OPTIONS,
    ) as ConsentTokenPayload & { typ?: string };
    if (decoded.typ !== 'oauth_consent' || !decoded.sub || !decoded.email || !decoded.provider) {
      throw new Error('Unexpected token type');
    }
    return decoded;
  } catch {
    throw new UnauthorizedError('Invalid or expired consent token');
  }
}

export function signOAuthStateToken(payload: OAuthStatePayload): string {
  return jwt.sign({ ...payload, typ: 'oauth_state' }, derivePurposeSecret('oauth_state'), {
    algorithm: JWT_ALGORITHM,
    expiresIn: '10m',
  });
}

export function verifyOAuthStateToken(token: string): OAuthStatePayload {
  try {
    const decoded = jwt.verify(
      token,
      derivePurposeSecret('oauth_state'),
      JWT_VERIFY_OPTIONS,
    ) as OAuthStatePayload & {
      typ?: string;
    };
    if (decoded.typ !== 'oauth_state' || !decoded.nonce || !decoded.provider) {
      throw new Error('Invalid state payload');
    }
    return {
      provider: decoded.provider,
      nonce: decoded.nonce,
      returnTo: decoded.returnTo,
    };
  } catch {
    throw new UnauthorizedError('Invalid or expired OAuth state parameter.');
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, config.BCRYPT_ROUNDS);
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
  return jwt.sign({ ...payload, typ: 'access' }, config.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function signRefreshToken(payload: Omit<AuthTokenPayload, 'iat' | 'exp'>): string {
  return jwt.sign({ ...payload, typ: 'refresh' }, config.JWT_REFRESH_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: config.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function assertValidStaffClaims(
  decoded: unknown,
  expectedTyp: 'access' | 'refresh',
): AuthTokenPayload {
  if (!decoded || typeof decoded !== 'object') {
    throw new Error('Invalid token payload');
  }
  const obj = decoded as Record<string, unknown>;
  if (obj.typ !== undefined && obj.typ !== expectedTyp) {
    throw new Error('Token type mismatch');
  }
  if (
    typeof obj.sub !== 'string' ||
    !obj.sub.trim() ||
    typeof obj.username !== 'string' ||
    !obj.username.trim() ||
    (obj.role !== 'ADMIN' && obj.role !== 'EDUCATOR')
  ) {
    throw new Error('Missing required staff auth claims');
  }
  return {
    sub: obj.sub,
    username: obj.username,
    role: obj.role,
    iat: typeof obj.iat === 'number' ? obj.iat : undefined,
    exp: typeof obj.exp === 'number' ? obj.exp : undefined,
  };
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET, JWT_VERIFY_OPTIONS);
    return assertValidStaffClaims(decoded, 'access');
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

export function verifyRefreshToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, config.JWT_REFRESH_SECRET, JWT_VERIFY_OPTIONS);
    return assertValidStaffClaims(decoded, 'refresh');
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }
}

export function signLinkToken(payload: LinkTokenPayload): string {
  return jwt.sign({ ...payload, typ: 'oauth_link' }, derivePurposeSecret('oauth_link'), {
    algorithm: JWT_ALGORITHM,
    expiresIn: '10m',
  });
}

export function verifyLinkToken(token: string): LinkTokenPayload {
  try {
    const decoded = jwt.verify(
      token,
      derivePurposeSecret('oauth_link'),
      JWT_VERIFY_OPTIONS,
    ) as LinkTokenPayload & {
      typ?: string;
    };
    if (decoded.typ !== 'oauth_link' || !decoded.sub || !decoded.email || !decoded.provider) {
      throw new Error('Unexpected token type');
    }
    return decoded;
  } catch {
    throw new UnauthorizedError('Invalid or expired account linking token');
  }
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientId = config.GOOGLE_CLIENT_ID,
): Promise<VerifiedGoogleIdentity> {
  const client = new OAuth2Client(clientId);
  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken,
      audience: clientId,
    });
  } catch {
    throw new UnauthorizedError('Invalid or expired Google sign-in token.');
  }
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email) {
    throw new UnauthorizedError('Invalid Google ID token payload');
  }
  if (payload.email_verified !== true) {
    throw new UnauthorizedError(
      'Your Google account email address must be verified before signing in.',
    );
  }
  return {
    sub: payload.sub,
    email: payload.email,
    emailVerified: true,
    fullName: payload.name ?? payload.email.split('@')[0],
  };
}

const appleJWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

function parseClaimBool(value: unknown): boolean {
  return value === true || value === 'true';
}

export async function verifyAppleIdToken(
  idToken: string,
  clientId = config.APPLE_CLIENT_ID,
  expectedNonce?: string,
): Promise<VerifiedAppleIdentity> {
  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(idToken, appleJWKS, {
      issuer: 'https://appleid.apple.com',
      audience: clientId,
    });
    payload = verified.payload as Record<string, unknown>;
  } catch {
    throw new UnauthorizedError('Invalid or expired Apple sign-in token.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new UnauthorizedError('Invalid Apple ID token payload');
  }
  if (expectedNonce) {
    const tokenNonce = typeof payload.nonce === 'string' ? payload.nonce : '';
    const hashedExpected = sha256Token(expectedNonce);
    if (tokenNonce !== expectedNonce && tokenNonce !== hashedExpected) {
      throw new UnauthorizedError('Apple sign-in nonce mismatch.');
    }
  }
  const email = typeof payload.email === 'string' ? payload.email : undefined;
  const emailVerified = email ? parseClaimBool(payload.email_verified) : undefined;
  const isPrivateEmail =
    parseClaimBool(payload.is_private_email) ||
    Boolean(email?.toLowerCase().endsWith('@privaterelay.appleid.com'));

  return {
    sub: payload.sub,
    email,
    emailVerified,
    isPrivateEmail,
  };
}

/**
 * Generates an ES256 Sign in with Apple client secret JWT (valid up to 180 days)
 * when APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_CLIENT_ID, and APPLE_PRIVATE_KEY are set.
 */
export async function generateAppleClientSecret(ttlSeconds = 3600): Promise<string> {
  if (
    !config.APPLE_CLIENT_ID ||
    !config.APPLE_TEAM_ID ||
    !config.APPLE_KEY_ID ||
    !config.APPLE_PRIVATE_KEY
  ) {
    throw new Error(
      'Apple client secret generation requires APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY.',
    );
  }
  const pem = config.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n');
  const privateKey = await importPKCS8(pem, 'ES256');
  const nowSec = Math.floor(Date.now() / 1000);
  const clampedTtl = Math.min(ttlSeconds, 180 * 24 * 60 * 60 - 60);

  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: config.APPLE_KEY_ID })
    .setIssuer(config.APPLE_TEAM_ID)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + clampedTtl)
    .setAudience('https://appleid.apple.com')
    .setSubject(config.APPLE_CLIENT_ID)
    .sign(privateKey);
}

export type UserAccessChecker = (
  userId: string,
) => Promise<{ isActive: boolean; approvalStatus: ApprovalStatus } | null>;

let userAccessChecker: UserAccessChecker | null = null;
const USER_ACCESS_CACHE_TTL_MS = 5000;
const userAccessCache = new Map<
  string,
  { isActive: boolean; approvalStatus: ApprovalStatus; expiresAt: number }
>();

export function registerUserAccessChecker(checker: UserAccessChecker): void {
  userAccessChecker = checker;
  userAccessCache.clear();
}

export function invalidateUserAccessCache(userId?: string): void {
  if (userId) {
    userAccessCache.delete(userId);
  } else {
    userAccessCache.clear();
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedError('Missing or invalid Authorization header'));
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const payload = verifyAccessToken(token);
    if (userAccessChecker) {
      const now = Date.now();
      const cached = userAccessCache.get(payload.sub);
      let status: { isActive: boolean; approvalStatus: ApprovalStatus } | null;
      if (cached && cached.expiresAt > now) {
        status = { isActive: cached.isActive, approvalStatus: cached.approvalStatus };
      } else {
        status = await userAccessChecker(payload.sub);
        if (status) {
          userAccessCache.set(payload.sub, {
            ...status,
            expiresAt: now + USER_ACCESS_CACHE_TTL_MS,
          });
        }
      }
      if (status && (!status.isActive || status.approvalStatus !== 'APPROVED')) {
        next(new UnauthorizedError('Your account access has been revoked or is inactive.'));
        return;
      }
    }
    req.user = payload;
    next();
  } catch (err) {
    next(err);
  }
}

export function signLearnerAccessToken(studentId: string): string {
  return jwt.sign(
    {
      sub: studentId,
      role: 'LEARNER',
      tokenType: 'learner',
      typ: 'learner_access',
    },
    derivePurposeSecret('learner_access'),
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    },
  );
}

export function signLearnerRefreshToken(studentId: string): string {
  return jwt.sign(
    {
      sub: studentId,
      role: 'LEARNER',
      tokenType: 'learner',
      typ: 'learner_refresh',
    },
    derivePurposeSecret('learner_refresh'),
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: config.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    },
  );
}

function assertValidLearnerClaims(
  decoded: unknown,
  expectedTyp: 'learner_access' | 'learner_refresh',
): LearnerAuthTokenPayload {
  if (!decoded || typeof decoded !== 'object') {
    throw new Error('Invalid learner token payload');
  }
  const obj = decoded as Record<string, unknown>;
  if (
    obj.typ !== expectedTyp ||
    obj.tokenType !== 'learner' ||
    obj.role !== 'LEARNER' ||
    typeof obj.sub !== 'string' ||
    !obj.sub.trim()
  ) {
    throw new Error('Invalid learner token claims');
  }
  return {
    sub: obj.sub,
    role: 'LEARNER',
    tokenType: 'learner',
    iat: typeof obj.iat === 'number' ? obj.iat : undefined,
    exp: typeof obj.exp === 'number' ? obj.exp : undefined,
  };
}

export function verifyLearnerAccessToken(token: string): LearnerAuthTokenPayload {
  try {
    const decoded = jwt.verify(token, derivePurposeSecret('learner_access'), JWT_VERIFY_OPTIONS);
    return assertValidLearnerClaims(decoded, 'learner_access');
  } catch {
    throw new UnauthorizedError('Invalid or expired learner access token');
  }
}

export function verifyLearnerRefreshToken(token: string): LearnerAuthTokenPayload {
  try {
    const decoded = jwt.verify(token, derivePurposeSecret('learner_refresh'), JWT_VERIFY_OPTIONS);
    return assertValidLearnerClaims(decoded, 'learner_refresh');
  } catch {
    throw new UnauthorizedError('Invalid or expired learner refresh token');
  }
}

export type LearnerAccessChecker = (
  studentId: string,
) => Promise<{ isActive: boolean; consentHomePractice: boolean } | null>;

let learnerAccessChecker: LearnerAccessChecker | null = null;
const learnerAccessCache = new Map<
  string,
  { isActive: boolean; consentHomePractice: boolean; expiresAt: number }
>();

export function registerLearnerAccessChecker(checker: LearnerAccessChecker): void {
  learnerAccessChecker = checker;
  learnerAccessCache.clear();
}

export function invalidateLearnerAccessCache(studentId?: string): void {
  if (studentId) {
    learnerAccessCache.delete(studentId);
  } else {
    learnerAccessCache.clear();
  }
}

export async function requireLearnerAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedError('Missing or invalid Authorization header'));
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const payload = verifyLearnerAccessToken(token);
    if (learnerAccessChecker) {
      const now = Date.now();
      const cached = learnerAccessCache.get(payload.sub);
      let status: { isActive: boolean; consentHomePractice: boolean } | null;
      if (cached && cached.expiresAt > now) {
        status = { isActive: cached.isActive, consentHomePractice: cached.consentHomePractice };
      } else {
        status = await learnerAccessChecker(payload.sub);
        if (status) {
          learnerAccessCache.set(payload.sub, {
            ...status,
            expiresAt: now + USER_ACCESS_CACHE_TTL_MS,
          });
        }
      }
      if (!status || !status.isActive) {
        next(new UnauthorizedError('Learner account is not active.'));
        return;
      }
      if (!status.consentHomePractice) {
        next(new ForbiddenError('Home practice consent is required to access learner sessions.'));
        return;
      }
    }
    req.learnerId = payload.sub;
    req.learnerToken = payload;
    next();
  } catch (err) {
    next(err);
  }
}

const loginAttempts = new Map<string, number[]>();
const recoveryAttempts = new Map<string, number[]>();
const searchAttempts = new Map<string, number[]>();
const pdfAttempts = new Map<string, number[]>();
const telemetryAttempts = new Map<string, number[]>();
const uploadAttempts = new Map<string, number[]>();

export function resetLoginRateLimiter(): void {
  loginAttempts.clear();
  recoveryAttempts.clear();
  searchAttempts.clear();
  pdfAttempts.clear();
  telemetryAttempts.clear();
  uploadAttempts.clear();
}

function recordWindowAttempt(
  store: Map<string, number[]>,
  key: string,
  windowMs: number,
  maxRequests: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const maxKeys = config.RATE_LIMIT_MAX_KEYS;

  // Periodically prune expired keys to keep memory bounded in long-lived instances
  if (store.size >= maxKeys) {
    for (const [k, stamps] of store.entries()) {
      const valid = stamps.filter((ts) => ts > windowStart);
      if (valid.length === 0) store.delete(k);
      else store.set(k, valid);
    }
    if (store.size >= maxKeys) {
      const oldestKey = store.keys().next().value;
      if (oldestKey) store.delete(oldestKey);
    }
  }

  const recent = (store.get(key) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= maxRequests) {
    store.set(key, recent);
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }
  recent.push(now);
  store.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function createWindowRateLimiter(options: {
  store: Map<string, number[]>;
  maxRequests: number;
  windowMs?: number;
  message: string;
  keyByUser?: boolean;
}) {
  const windowMs = options.windowMs ?? config.LOGIN_RATE_LIMIT_WINDOW_MS;
  return (req: Request, _res: Response, next: NextFunction): void => {
    const key = options.keyByUser && req.user?.sub ? `user:${req.user.sub}` : (req.ip ?? 'unknown');
    const result = recordWindowAttempt(options.store, key, windowMs, options.maxRequests);
    if (!result.allowed) {
      next(new TooManyRequestsError(options.message, result.retryAfterSeconds));
      return;
    }
    next();
  };
}

export function loginRateLimiter(maxRequests = config.LOGIN_RATE_LIMIT_MAX) {
  return createWindowRateLimiter({
    store: loginAttempts,
    maxRequests,
    message: 'Too many login attempts. Please wait before retrying.',
  });
}

export function recoveryRateLimiter(maxRequests = config.RECOVERY_RATE_LIMIT_MAX) {
  return createWindowRateLimiter({
    store: recoveryAttempts,
    maxRequests,
    message: 'Too many password recovery requests. Please try again later.',
  });
}

export function searchRateLimiter(maxRequests = config.SEARCH_RATE_LIMIT_MAX) {
  return createWindowRateLimiter({
    store: searchAttempts,
    maxRequests,
    keyByUser: true,
    message: 'Too many search requests. Please wait a moment before searching again.',
  });
}

export function pdfRateLimiter(maxRequests = config.PDF_RATE_LIMIT_MAX) {
  return createWindowRateLimiter({
    store: pdfAttempts,
    maxRequests,
    keyByUser: true,
    message: 'Too many report export requests. Please wait a moment before generating another PDF.',
  });
}

export function telemetryRateLimiter(maxRequests = config.TELEMETRY_RATE_LIMIT_MAX) {
  return createWindowRateLimiter({
    store: telemetryAttempts,
    maxRequests,
    keyByUser: true,
    message: 'Too many telemetry sync requests. Backing off briefly.',
  });
}

export function uploadRateLimiter(maxRequests = config.UPLOAD_RATE_LIMIT_MAX) {
  return createWindowRateLimiter({
    store: uploadAttempts,
    maxRequests,
    keyByUser: true,
    message: 'Too many media upload requests. Please wait a moment before uploading again.',
  });
}
