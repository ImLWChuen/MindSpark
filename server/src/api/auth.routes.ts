import crypto from 'node:crypto';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { setServerTiming } from '@infra/monitoring/serverTiming.js';
import type { OAuthProvidersConfig } from '@shared/types/auth.types.js';
import {
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
  type User,
} from '@shared/models/user.model.js';
import {
  generateInternalUsername,
  hashPassword,
  loginRateLimiter,
  recoveryRateLimiter,
  requireAuth,
  sha256Token,
  signAccessToken,
  signConsentToken,
  signLinkToken,
  signOAuthStateToken,
  signRefreshToken,
  verifyAppleIdToken,
  verifyConsentToken,
  verifyGoogleIdToken,
  verifyLinkToken,
  verifyOAuthStateToken,
  verifyPassword,
  verifyRefreshToken,
} from '@infra/authentication/index.js';
import { config, getVercelAllowedOrigins } from '@infra/configuration/index.js';
import { buildPasswordResetEmail, sendEmail } from '@infra/configuration/email.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import {
  normalizeEmail,
  PrismaOAuthHandoffRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';

const INVALID_CREDENTIALS_MESSAGE = 'Incorrect email, username, or password.';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    email: z.string().trim().email(),
    password: z.string().min(6).max(100),
    termsAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Terms of Service.' }),
    }),
    privacyAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Privacy Policy.' }),
    }),
  })
  .strict();

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(6).max(100),
});

const googleAuthSchema = z.object({
  idToken: z.string().min(1),
  termsAccepted: z.boolean().optional(),
  privacyAccepted: z.boolean().optional(),
});

const appleAuthSchema = z.object({
  idToken: z.string().min(1),
  fullName: z.string().trim().max(100).optional(),
  termsAccepted: z.boolean().optional(),
  privacyAccepted: z.boolean().optional(),
});

const completeOAuthConsentSchema = z.object({
  consentToken: z.string().min(1),
  termsAccepted: z.literal(true),
  privacyAccepted: z.literal(true),
});

const linkProviderSchema = z.union([
  z.object({
    linkToken: z.string().min(1),
    password: z.string().min(1),
  }),
  z.object({
    consentToken: z.string().min(1),
    username: z.string().trim().min(1),
    password: z.string().min(1),
  }),
]);

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export interface OAuthVerifiers {
  verifyGoogle: typeof verifyGoogleIdToken;
  verifyApple: typeof verifyAppleIdToken;
}

const oauthVerifiers: OAuthVerifiers = {
  verifyGoogle: verifyGoogleIdToken,
  verifyApple: verifyAppleIdToken,
};

export function registerOAuthVerifiers(overrides: Partial<OAuthVerifiers>): void {
  if (overrides.verifyGoogle) oauthVerifiers.verifyGoogle = overrides.verifyGoogle;
  if (overrides.verifyApple) oauthVerifiers.verifyApple = overrides.verifyApple;
}

const userRepo = new PrismaUserRepository();
const handoffRepo = new PrismaOAuthHandoffRepository();
export const authRouter = Router();

const OAUTH_HANDOFF_COOKIE = 'ms_oauth_handoff';
const OAUTH_HANDOFF_TTL_MS = config.OAUTH_HANDOFF_TTL_MS;

function parseCookieHeader(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function buildHandoffCookie(value: string, maxAgeSeconds: number, isSecure: boolean): string {
  const parts = [
    `${OAUTH_HANDOFF_COOKIE}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth/oauth-handoff',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

const oauthHandoffSchema = z.object({
  code: z.string().trim().min(16).max(256),
});

/**
 * Single server-side eligibility rule wherever a staff session is issued or renewed.
 */
function assertStaffEligible(user: User): void {
  if (user.approvalStatus === 'PENDING') {
    throw new AppError(
      403,
      'ACCOUNT_PENDING',
      'Your educator account is awaiting administrator approval.',
    );
  }
  if (user.approvalStatus !== 'APPROVED' || !user.isActive) {
    throw new ForbiddenError('This account is not active.');
  }
}

function issueSession(user: User) {
  assertStaffEligible(user);
  const tokenPayload = { sub: user.id, username: user.username, role: user.role };
  return {
    token: signAccessToken(tokenPayload),
    refreshToken: signRefreshToken(tokenPayload),
    user,
  };
}

authRouter.post('/login', loginRateLimiter(), async (req, res, next) => {
  try {
    const { username, password } = loginSchema.parse(req.body);
    const found = await userRepo.findByUsernameWithPassword(username);

    // Always verify password before revealing approval status
    if (!found || !found.passwordHash) {
      await recordAudit({
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: 'Failed login attempt for unknown or passwordless account',
      });
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      await recordAudit({
        userId: found.id,
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: `Invalid password for username=${found.username}`,
      });
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
    }

    const { passwordHash: _omitted, ...safeUser } = found;
    void _omitted;

    // Only check eligibility after password verification succeeds
    assertStaffEligible(safeUser);

    await recordAudit({
      userId: safeUser.id,
      action: 'LOGIN_SUCCESS',
      resource: 'AUTH',
      details: `User ${safeUser.username} (${safeUser.role}) logged in`,
    });

    res.json(issueSession(safeUser));
  } catch (err) {
    next(err);
  }
});

// Public Educator Registration -> always creates PENDING EDUCATOR with recorded legal consent
authRouter.post('/register', async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const normalizedEmail = normalizeEmail(input.email);

    const existingEmail = await userRepo.findByEmail(normalizedEmail);
    if (existingEmail) {
      throw new ConflictError('An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const pending = await userRepo.createPendingEducator({
      fullName: input.fullName,
      username: generateInternalUsername(normalizedEmail),
      email: normalizedEmail,
      passwordHash,
      termsAcceptedVersion: CURRENT_TERMS_VERSION,
      privacyAcceptedVersion: CURRENT_PRIVACY_VERSION,
      legalAcceptedAt: new Date(),
    });

    await recordAudit({
      userId: pending.id,
      action: 'EDUCATOR_REGISTRATION_REQUESTED',
      resource: `USER:${pending.id}`,
      details: `Pending educator registration for ${pending.email}`,
    });

    res.status(201).json({
      status: 'PENDING',
      message: 'Awaiting administrator approval.',
    });
  } catch (err) {
    next(err);
  }
});

// Password Recovery: identical response whether email exists or not; single-use expiring token; never log token
authRouter.post('/forgot-password', recoveryRateLimiter(), async (req, res, next) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const normalizedEmail = normalizeEmail(email);
    const user = await userRepo.findByEmail(normalizedEmail);

    if (user && user.isActive && user.approvalStatus === 'APPROVED') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256Token(rawToken);
      const expiresAt = new Date(Date.now() + config.PASSWORD_RESET_TTL_MINUTES * 60_000);

      await userRepo.createPasswordResetToken(user.id, tokenHash, expiresAt);

      const resetUrl = `${config.CLIENT_ORIGIN}/#/reset-password?token=${rawToken}`;
      const resetEmail = buildPasswordResetEmail({
        recipientName: user.fullName,
        resetUrl,
        expiresMinutes: config.PASSWORD_RESET_TTL_MINUTES,
        appOrigin: config.CLIENT_ORIGIN,
      });
      await sendEmail({
        to: user.email,
        subject: resetEmail.subject,
        text: resetEmail.text,
        html: resetEmail.html,
      });

      await recordAudit({
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        resource: `USER:${user.id}`,
      });
    }

    res.json({
      message: 'If an account with that email exists, a password reset link has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = resetPasswordSchema.parse(req.body);
    const tokenHash = sha256Token(token);
    const passwordHash = await hashPassword(newPassword);

    const updatedUserId = await userRepo.consumePasswordResetTokenAndUpdatePassword(
      tokenHash,
      passwordHash,
    );

    if (!updatedUserId) {
      throw new ValidationError('This password reset link is invalid or has expired.');
    }

    await recordAudit({
      userId: updatedUserId,
      action: 'PASSWORD_RESET_COMPLETED',
      resource: `USER:${updatedUserId}`,
    });

    res.json({ message: 'Your password has been updated. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/providers', (_req, res) => {
  const payload: OAuthProvidersConfig = {
    google: {
      configured: Boolean(config.GOOGLE_CLIENT_ID),
      clientId: config.GOOGLE_CLIENT_ID || undefined,
    },
    apple: {
      configured: Boolean(config.APPLE_CLIENT_ID),
      clientId: config.APPLE_CLIENT_ID || undefined,
      redirectUri: config.APPLE_REDIRECT_URI || undefined,
    },
  };
  res.json(payload);
});

const oauthStateRequestSchema = z.object({
  provider: z.enum(['google', 'apple']),
});

authRouter.post('/oauth-state', (req, res, next) => {
  try {
    const { provider } = oauthStateRequestSchema.parse(req.body);
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = signOAuthStateToken({ provider, nonce });
    res.json({ state, nonce });
  } catch (err) {
    next(err);
  }
});

async function handleProviderSignIn(
  provider: 'google' | 'apple',
  sub: string,
  email: string | undefined,
  fullName: string | undefined,
  termsAccepted?: boolean,
  privacyAccepted?: boolean,
  meta?: { emailVerified?: boolean; isPrivateEmail?: boolean },
) {
  const bySub =
    provider === 'google'
      ? await userRepo.findByGoogleSub(sub)
      : await userRepo.findByAppleSub(sub);

  if (bySub) {
    assertStaffEligible(bySub);
    await recordAudit({
      userId: bySub.id,
      action: `LOGIN_${provider.toUpperCase()}_SUCCESS`,
      resource: 'AUTH',
    });
    return { kind: 'SESSION' as const, data: issueSession(bySub) };
  }

  if (!email) {
    throw new ValidationError(
      `Your ${provider === 'google' ? 'Google' : 'Apple'} sign-in did not include an email address.`,
    );
  }

  if (meta?.emailVerified === false) {
    throw new ForbiddenError(
      `Your ${provider === 'google' ? 'Google' : 'Apple'} email address is not verified. Verify it with your provider before signing in.`,
    );
  }

  const normalizedEmail = normalizeEmail(email);
  const existingByEmail = await userRepo.findByEmail(normalizedEmail);
  if (existingByEmail) {
    // Never auto-link by email without proving ownership of the existing MindSpark password account.
    const linkToken = signLinkToken({
      provider,
      sub,
      email: normalizedEmail,
      emailVerified: meta?.emailVerified ?? true,
      isPrivateEmail: meta?.isPrivateEmail ?? false,
      fullName,
    });
    return {
      kind: 'LINK_REQUIRED' as const,
      handoffPayload: {
        provider,
        sub,
        email: normalizedEmail,
        emailVerified: meta?.emailVerified ?? true,
        isPrivateEmail: meta?.isPrivateEmail ?? false,
        fullName,
        message: `An account with ${normalizedEmail} already exists. Enter your MindSpark password to link it.`,
      },
      data: {
        code: 'LINK_REQUIRED' as const,
        message: `An account with ${normalizedEmail} already exists. Enter your MindSpark password to link it.`,
        provider,
        email: normalizedEmail,
        linkToken,
      },
    };
  }

  // New user: enforce explicit Terms & Privacy consent on the server before creating PENDING EDUCATOR account.
  // Persist Apple's first-authorization fullName inside the signed consentToken immediately.
  const resolvedName = fullName?.trim() || normalizedEmail.split('@')[0];
  if (termsAccepted !== true || privacyAccepted !== true) {
    const consentToken = signConsentToken({
      provider,
      sub,
      email: normalizedEmail,
      emailVerified: meta?.emailVerified ?? true,
      isPrivateEmail: meta?.isPrivateEmail ?? false,
      fullName: resolvedName,
    });
    return {
      kind: 'CONSENT_REQUIRED' as const,
      handoffPayload: {
        provider,
        sub,
        email: normalizedEmail,
        emailVerified: meta?.emailVerified ?? true,
        isPrivateEmail: meta?.isPrivateEmail ?? false,
        fullName: resolvedName,
        message: 'Please review and accept the Terms of Service and Privacy Policy to continue.',
      },
      data: {
        code: 'CONSENT_REQUIRED' as const,
        message: 'Please review and accept the Terms of Service and Privacy Policy to continue.',
        provider,
        email: normalizedEmail,
        fullName: resolvedName,
        consentToken,
      },
    };
  }

  const pending = await userRepo.createPendingEducator({
    username: generateInternalUsername(normalizedEmail),
    email: normalizedEmail,
    fullName: resolvedName,
    googleSub: provider === 'google' ? sub : undefined,
    appleSub: provider === 'apple' ? sub : undefined,
    emailVerified: meta?.emailVerified ?? true,
    isPrivateEmail: meta?.isPrivateEmail ?? false,
    termsAcceptedVersion: CURRENT_TERMS_VERSION,
    privacyAcceptedVersion: CURRENT_PRIVACY_VERSION,
    legalAcceptedAt: new Date(),
  });

  await recordAudit({
    userId: pending.id,
    action: `EDUCATOR_REGISTRATION_${provider.toUpperCase()}_PENDING`,
    resource: `USER:${pending.id}`,
  });

  return {
    kind: 'PENDING' as const,
    data: {
      status: 'PENDING' as const,
      message: 'Awaiting administrator approval.',
    },
  };
}

authRouter.post('/google', async (req, res, next) => {
  try {
    if (!config.GOOGLE_CLIENT_ID) {
      throw new AppError(
        503,
        'PROVIDER_NOT_CONFIGURED',
        'Google sign-in is not available right now. Please sign in with your email or username.',
      );
    }
    const { idToken, termsAccepted, privacyAccepted } = googleAuthSchema.parse(req.body);
    const verified = await oauthVerifiers.verifyGoogle(idToken, config.GOOGLE_CLIENT_ID);
    const result = await handleProviderSignIn(
      'google',
      verified.sub,
      verified.email,
      verified.fullName,
      termsAccepted,
      privacyAccepted,
      { emailVerified: verified.emailVerified },
    );

    if (result.kind === 'CONSENT_REQUIRED') {
      res.status(428).json(result.data);
      return;
    }
    if (result.kind === 'LINK_REQUIRED') {
      res.status(409).json(result.data);
      return;
    }
    if (result.kind === 'PENDING') {
      res.status(202).json(result.data);
      return;
    }
    res.json(result.data);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/apple', async (req, res, next) => {
  try {
    if (!config.APPLE_CLIENT_ID) {
      throw new AppError(
        503,
        'PROVIDER_NOT_CONFIGURED',
        'Apple sign-in is not available right now. Please sign in with your email or username.',
      );
    }
    const { idToken, fullName, termsAccepted, privacyAccepted } = appleAuthSchema.parse(req.body);
    const verified = await oauthVerifiers.verifyApple(idToken, config.APPLE_CLIENT_ID);
    const result = await handleProviderSignIn(
      'apple',
      verified.sub,
      verified.email,
      fullName,
      termsAccepted,
      privacyAccepted,
      { emailVerified: verified.emailVerified, isPrivateEmail: verified.isPrivateEmail },
    );

    if (result.kind === 'CONSENT_REQUIRED') {
      res.status(428).json(result.data);
      return;
    }
    if (result.kind === 'LINK_REQUIRED') {
      res.status(409).json(result.data);
      return;
    }
    if (result.kind === 'PENDING') {
      res.status(202).json(result.data);
      return;
    }
    res.json(result.data);
  } catch (err) {
    next(err);
  }
});

function resolveAppleCallbackClientBase(req: Request): string {
  const fallback = config.CLIENT_ORIGIN.replace(/\/+$/, '');
  const host = req.get('host')?.trim();
  if (!host) return fallback;
  const proto = req.secure || req.protocol === 'https' ? 'https' : 'http';
  const candidate = `${proto}://${host}`.replace(/\/+$/, '');

  const trustedOrigins = new Set<string>([
    fallback,
    ...config.CORS_ORIGIN.split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter((s) => Boolean(s) && s !== '*'),
    ...getVercelAllowedOrigins(),
  ]);

  return trustedOrigins.has(candidate) ? candidate : fallback;
}

/**
 * Apple Sign In `response_mode=form_post` callback handler.
 * Validates signed CSRF `state` & nonce, extracts first-authorization `user` name JSON,
 * and either returns JSON (when Accept prefers json) or creates a short-lived, single-use,
 * browser-bound handoff code (paired with an HttpOnly cookie) and redirects to `#/oauth-callback`.
 * Session JWTs are never placed in redirect URLs or persisted in the database.
 */
authRouter.post('/apple/callback', async (req, res, next) => {
  const prefersJson = req.accepts(['html', 'json']) === 'json';
  const clientBase = resolveAppleCallbackClientBase(req);
  const isSecureCookie = config.NODE_ENV === 'production' || req.secure;

  async function redirectWithHandoff(
    outcomeKind: 'SESSION' | 'PENDING' | 'CONSENT_REQUIRED' | 'LINK_REQUIRED' | 'ERROR',
    payload: Record<string, unknown>,
  ): Promise<void> {
    const rawCode = crypto.randomBytes(32).toString('hex');
    const browserToken = crypto.randomBytes(32).toString('hex');
    await handoffRepo.create({
      codeHash: sha256Token(rawCode),
      browserTokenHash: sha256Token(browserToken),
      provider: 'apple',
      outcomeKind,
      payloadJson: JSON.stringify(payload),
      expiresAt: new Date(Date.now() + OAUTH_HANDOFF_TTL_MS),
    });
    res.setHeader(
      'Set-Cookie',
      buildHandoffCookie(browserToken, Math.floor(OAUTH_HANDOFF_TTL_MS / 1000), isSecureCookie),
    );
    res.redirect(303, `${clientBase}/#/oauth-callback?code=${encodeURIComponent(rawCode)}`);
  }

  try {
    if (!config.APPLE_CLIENT_ID) {
      throw new AppError(
        503,
        'PROVIDER_NOT_CONFIGURED',
        'Apple sign-in is not available right now. Please sign in with your email or username.',
      );
    }

    const body = req.body as Record<string, unknown>;
    if (typeof body.error === 'string' && body.error) {
      throw new UnauthorizedError(`Apple sign-in was cancelled (${body.error}).`);
    }

    const idToken = typeof body.id_token === 'string' ? body.id_token : '';
    const stateRaw = typeof body.state === 'string' ? body.state : '';
    if (!idToken || !stateRaw) {
      throw new ValidationError('Missing id_token or state in Apple callback.');
    }

    const statePayload = verifyOAuthStateToken(stateRaw);
    if (statePayload.provider !== 'apple') {
      throw new UnauthorizedError('OAuth state provider mismatch.');
    }

    // Apple sends `user` JSON (with name) ONLY on the very first authorization
    let appleFullName: string | undefined;
    if (typeof body.user === 'string' && body.user.trim()) {
      try {
        const parsedUser = JSON.parse(body.user) as {
          name?: { firstName?: string; lastName?: string };
        };
        const composed =
          `${parsedUser.name?.firstName ?? ''} ${parsedUser.name?.lastName ?? ''}`.trim();
        if (composed) appleFullName = composed.slice(0, 100);
      } catch {
        // Ignore malformed optional user JSON
      }
    }

    const verified = await oauthVerifiers.verifyApple(
      idToken,
      config.APPLE_CLIENT_ID,
      statePayload.nonce,
    );
    const result = await handleProviderSignIn(
      'apple',
      verified.sub,
      verified.email,
      appleFullName,
      false,
      false,
      { emailVerified: verified.emailVerified, isPrivateEmail: verified.isPrivateEmail },
    );

    if (prefersJson) {
      if (result.kind === 'CONSENT_REQUIRED') {
        res.status(428).json(result.data);
        return;
      }
      if (result.kind === 'LINK_REQUIRED') {
        res.status(409).json(result.data);
        return;
      }
      if (result.kind === 'PENDING') {
        res.status(202).json(result.data);
        return;
      }
      res.json(result.data);
      return;
    }

    if (result.kind === 'SESSION') {
      await redirectWithHandoff('SESSION', { userId: result.data.user.id });
      return;
    }
    if (result.kind === 'PENDING') {
      await redirectWithHandoff('PENDING', {
        status: 'PENDING',
        message: result.data.message,
      });
      return;
    }
    if (result.kind === 'CONSENT_REQUIRED') {
      await redirectWithHandoff('CONSENT_REQUIRED', result.handoffPayload);
      return;
    }
    await redirectWithHandoff('LINK_REQUIRED', result.handoffPayload);
  } catch (err) {
    if (prefersJson) {
      next(err);
      return;
    }
    try {
      const status = err instanceof AppError ? err.statusCode : 400;
      const code = err instanceof AppError ? err.code : 'OAUTH_CALLBACK_ERROR';
      const message =
        err instanceof AppError
          ? err.message
          : 'Unable to complete Apple sign-in. Please try again.';
      await redirectWithHandoff('ERROR', { status, code, message });
    } catch (handoffErr) {
      next(handoffErr);
    }
  }
});

/**
 * Redeems a single-use, browser-bound OAuth redirect handoff code paired with the
 * `ms_oauth_handoff` HttpOnly cookie set by `/api/auth/apple/callback`.
 */
authRouter.post('/oauth-handoff', async (req, res, next) => {
  const isSecureCookie = config.NODE_ENV === 'production' || req.secure;
  try {
    const { code } = oauthHandoffSchema.parse(req.body);
    const browserToken = parseCookieHeader(req.headers.cookie, OAUTH_HANDOFF_COOKIE);
    res.setHeader('Set-Cookie', buildHandoffCookie('', 0, isSecureCookie));

    if (!browserToken) {
      throw new UnauthorizedError(
        'Missing browser sign-in verification cookie. Please start sign-in again.',
      );
    }

    const record = await handoffRepo.consume(sha256Token(code), sha256Token(browserToken));
    if (!record) {
      throw new UnauthorizedError(
        'This sign-in continuation code is invalid, expired, or has already been used.',
      );
    }

    const payload = JSON.parse(record.payloadJson) as Record<string, unknown>;

    if (record.outcomeKind === 'SESSION') {
      const userId = typeof payload.userId === 'string' ? payload.userId : '';
      const user = userId ? await userRepo.findById(userId) : null;
      if (!user) {
        throw new UnauthorizedError('User account not found.');
      }
      res.json(issueSession(user));
      return;
    }

    if (record.outcomeKind === 'PENDING') {
      res.status(202).json({
        status: 'PENDING',
        message:
          typeof payload.message === 'string'
            ? payload.message
            : 'Awaiting administrator approval.',
      });
      return;
    }

    if (record.outcomeKind === 'CONSENT_REQUIRED') {
      const provider = (payload.provider === 'google' ? 'google' : 'apple') as 'google' | 'apple';
      const sub = String(payload.sub ?? '');
      const email = String(payload.email ?? '');
      const fullName = String(payload.fullName ?? '');
      const consentToken = signConsentToken({
        provider,
        sub,
        email,
        emailVerified: Boolean(payload.emailVerified ?? true),
        isPrivateEmail: Boolean(payload.isPrivateEmail ?? false),
        fullName,
      });
      res.status(428).json({
        code: 'CONSENT_REQUIRED',
        message:
          typeof payload.message === 'string'
            ? payload.message
            : 'Please review and accept the Terms of Service and Privacy Policy to continue.',
        provider,
        email,
        fullName,
        consentToken,
      });
      return;
    }

    if (record.outcomeKind === 'LINK_REQUIRED') {
      const provider = (payload.provider === 'google' ? 'google' : 'apple') as 'google' | 'apple';
      const sub = String(payload.sub ?? '');
      const email = String(payload.email ?? '');
      const linkToken = signLinkToken({
        provider,
        sub,
        email,
        emailVerified: Boolean(payload.emailVerified ?? true),
        isPrivateEmail: Boolean(payload.isPrivateEmail ?? false),
        fullName: typeof payload.fullName === 'string' ? payload.fullName : undefined,
      });
      res.status(409).json({
        code: 'LINK_REQUIRED',
        message:
          typeof payload.message === 'string'
            ? payload.message
            : `An account with ${email} already exists. Enter your MindSpark password to link it.`,
        provider,
        email,
        linkToken,
      });
      return;
    }

    const errStatus = typeof payload.status === 'number' ? payload.status : 400;
    const errCode = typeof payload.code === 'string' ? payload.code : 'OAUTH_CALLBACK_ERROR';
    const errMsg =
      typeof payload.message === 'string'
        ? payload.message
        : 'Unable to complete sign-in. Please try again.';
    throw new AppError(errStatus, errCode, errMsg);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/complete-oauth-registration', async (req, res, next) => {
  try {
    const { consentToken } = completeOAuthConsentSchema.parse(req.body);
    const payload = verifyConsentToken(consentToken);

    const existingSub =
      payload.provider === 'google'
        ? await userRepo.findByGoogleSub(payload.sub)
        : await userRepo.findByAppleSub(payload.sub);
    if (existingSub) {
      assertStaffEligible(existingSub);
      res.json(issueSession(existingSub));
      return;
    }

    const existingEmail = await userRepo.findByEmail(payload.email);
    if (existingEmail) {
      const linkToken = signLinkToken({
        provider: payload.provider,
        sub: payload.sub,
        email: payload.email,
      });
      res.status(409).json({
        code: 'LINK_REQUIRED',
        message: `An account with ${payload.email} already exists. Enter your MindSpark password to link it.`,
        provider: payload.provider,
        email: payload.email,
        linkToken,
      });
      return;
    }

    const pending = await userRepo.createPendingEducator({
      username: generateInternalUsername(payload.email),
      email: payload.email,
      fullName: payload.fullName,
      googleSub: payload.provider === 'google' ? payload.sub : undefined,
      appleSub: payload.provider === 'apple' ? payload.sub : undefined,
      emailVerified: payload.emailVerified ?? true,
      isPrivateEmail: payload.isPrivateEmail ?? false,
      termsAcceptedVersion: CURRENT_TERMS_VERSION,
      privacyAcceptedVersion: CURRENT_PRIVACY_VERSION,
      legalAcceptedAt: new Date(),
    });

    await recordAudit({
      userId: pending.id,
      action: `EDUCATOR_REGISTRATION_${payload.provider.toUpperCase()}_PENDING`,
      resource: `USER:${pending.id}`,
    });

    res.status(201).json({
      status: 'PENDING',
      message: 'Awaiting administrator approval.',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/link-provider', async (req, res, next) => {
  try {
    const parsed = linkProviderSchema.parse(req.body);
    let provider: 'google' | 'apple';
    let sub: string;
    let providerEmail: string;
    let emailVerified = true;
    let isPrivateEmail = false;
    let fullName: string | undefined;
    let lookupIdentifier: string;

    if ('linkToken' in parsed) {
      const payload = verifyLinkToken(parsed.linkToken);
      provider = payload.provider;
      sub = payload.sub;
      providerEmail = payload.email;
      emailVerified = payload.emailVerified ?? true;
      isPrivateEmail = payload.isPrivateEmail ?? false;
      fullName = payload.fullName;
      lookupIdentifier = payload.email;
    } else {
      const payload = verifyConsentToken(parsed.consentToken);
      provider = payload.provider;
      sub = payload.sub;
      providerEmail = payload.email;
      emailVerified = payload.emailVerified ?? true;
      isPrivateEmail = payload.isPrivateEmail ?? false;
      fullName = payload.fullName;
      lookupIdentifier = parsed.username;
    }

    const found = await userRepo.findByUsernameWithPassword(lookupIdentifier);
    if (!found || !found.passwordHash) {
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
    }

    const valid = await verifyPassword(parsed.password, found.passwordHash);
    if (!valid) {
      throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
    }

    const { passwordHash: _omitted, ...safeUser } = found;
    void _omitted;

    // Enforce eligibility BEFORE writing provider association
    assertStaffEligible(safeUser);

    const updated = await userRepo.linkProviderSub(safeUser.id, provider, sub, {
      email: providerEmail,
      emailVerified,
      isPrivateEmail,
      displayName: fullName ?? safeUser.fullName,
    });
    await recordAudit({
      userId: updated.id,
      action: `LINK_${provider.toUpperCase()}_ACCOUNT`,
      resource: `USER:${updated.id}`,
    });

    res.json(issueSession(updated));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  const started = performance.now();
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const payload = verifyRefreshToken(refreshToken);
    const user = await userRepo.findById(payload.sub);
    const queryDone = performance.now();
    if (!user) {
      throw new UnauthorizedError('User account not found');
    }

    assertStaffEligible(user);

    const token = signAccessToken({ sub: user.id, username: user.username, role: user.role });
    setServerTiming(res, {
      authMs: queryDone - started,
      queryMs: 0,
      serializeMs: performance.now() - queryDone,
    });
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await userRepo.findById(req.user!.sub);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }
    assertStaffEligible(user);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

const optionalProfileText = (max: number) => z.string().trim().max(max).nullable().optional();

const emailNotificationsPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    sessionCompleted: z.boolean().optional(),
    rewardUnlocked: z.boolean().optional(),
    observationAdded: z.boolean().optional(),
    assignmentUpdated: z.boolean().optional(),
    weeklyReportReady: z.boolean().optional(),
  })
  .strict();

const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100)
      .optional(),
    title: optionalProfileText(30),
    titlePlacement: z.enum(['before', 'after', 'none']).nullable().optional(),
    avatarUrl: z.string().max(1_500_000, 'Profile picture is too large').nullable().optional(),
    dateOfBirth: optionalProfileText(30),
    homeAddress: optionalProfileText(300),
    nationality: optionalProfileText(80),
    qualifications: optionalProfileText(200),
    gender: optionalProfileText(40),
    officePhone: optionalProfileText(40),
    personalPhone: optionalProfileText(40),
    roomNumber: optionalProfileText(40),
    emailNotifications: emailNotificationsPatchSchema.optional(),
  })
  .strict();

authRouter.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const existing = await userRepo.findById(req.user!.sub);
    if (!existing) {
      throw new UnauthorizedError('User not found');
    }
    assertStaffEligible(existing);

    const parsed = updateProfileSchema.parse(req.body);
    const updated = await userRepo.update(existing.id, parsed);

    await recordAudit({
      userId: existing.id,
      action: 'UPDATE_PROFILE',
      resource: `user:${existing.id}`,
      details: parsed.emailNotifications
        ? 'Updated educator profile / email notification preferences'
        : 'Updated educator profile details',
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

const linkGoogleAuthenticatedSchema = z.object({
  idToken: z.string().min(10),
});

authRouter.post('/me/link-google', requireAuth, async (req, res, next) => {
  try {
    if (!config.GOOGLE_CLIENT_ID) {
      throw new AppError(
        503,
        'PROVIDER_NOT_CONFIGURED',
        'Google sign-in is not configured in this environment.',
      );
    }
    const existing = await userRepo.findById(req.user!.sub);
    if (!existing) {
      throw new UnauthorizedError('User not found');
    }
    assertStaffEligible(existing);

    const { idToken } = linkGoogleAuthenticatedSchema.parse(req.body);
    const verified = await oauthVerifiers.verifyGoogle(idToken, config.GOOGLE_CLIENT_ID);
    if (!verified.emailVerified) {
      throw new ForbiddenError('Your Google email address must be verified before linking.');
    }

    const updated = await userRepo.linkProviderSub(existing.id, 'google', verified.sub, {
      email: verified.email,
      emailVerified: true,
      isPrivateEmail: false,
      displayName: verified.fullName ?? existing.fullName,
    });

    await recordAudit({
      userId: existing.id,
      action: 'LINK_GOOGLE_ACCOUNT',
      resource: `USER:${existing.id}`,
      details: `Linked Google account (${verified.email}) from Settings`,
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

const STAFF_QR_TTL_DAYS = 90;

const staffQrLoginSchema = z
  .object({
    qrToken: z.string().trim().min(16).max(160),
  })
  .strict();

authRouter.post('/me/qr-token', requireAuth, async (req, res, next) => {
  try {
    const existing = await userRepo.findById(req.user!.sub);
    if (!existing) {
      throw new UnauthorizedError('User not found');
    }
    assertStaffEligible(existing);

    const rawToken = `msq_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = sha256Token(rawToken);
    const expiresAt = new Date(Date.now() + STAFF_QR_TTL_DAYS * 86_400_000);

    await userRepo.issueStaffQrToken(existing.id, tokenHash, expiresAt);

    await recordAudit({
      userId: existing.id,
      action: 'STAFF_QR_TOKEN_ISSUED',
      resource: `USER:${existing.id}`,
      details: `Issued new revocable staff QR sign-in pass for ${existing.username}`,
    });

    res.status(201).json({
      qrToken: rawToken,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/qr-login', loginRateLimiter(), async (req, res, next) => {
  try {
    const { qrToken } = staffQrLoginSchema.parse(req.body);
    const tokenHash = sha256Token(qrToken);
    const user = await userRepo.findUserByStaffQrTokenHash(tokenHash);
    if (!user) {
      await recordAudit({
        action: 'LOGIN_QR_FAILED',
        resource: 'AUTH',
        details: 'Invalid, expired, or revoked staff QR sign-in pass',
      });
      throw new UnauthorizedError('This QR sign-in code is invalid or no longer active.');
    }

    assertStaffEligible(user);

    await recordAudit({
      userId: user.id,
      action: 'LOGIN_QR_SUCCESS',
      resource: `AUTH`,
      details: `Staff user ${user.username} (${user.role}) signed in via QR pass`,
    });

    res.json(issueSession(user));
  } catch (err) {
    next(err);
  }
});
