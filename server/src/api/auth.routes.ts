import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { OAuthProvidersConfig } from '@shared/types/auth.types.js';
import type { User } from '@shared/models/user.model.js';
import {
  hashPassword,
  loginRateLimiter,
  recoveryRateLimiter,
  requireAuth,
  sha256Token,
  signAccessToken,
  signLinkToken,
  signRefreshToken,
  verifyAppleIdToken,
  verifyGoogleIdToken,
  verifyLinkToken,
  verifyPassword,
  verifyRefreshToken,
} from '@infra/authentication/index.js';
import { config } from '@infra/configuration/index.js';
import { sendEmail } from '@infra/configuration/email.js';
import {
  AppError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { PrismaUserRepository } from '@data/repositories/prisma.repositories.js';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    username: z.string().trim().min(3).max(40),
    email: z.string().trim().email(),
    password: z.string().min(6).max(100),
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
});

const appleAuthSchema = z.object({
  idToken: z.string().min(1),
  fullName: z.string().trim().max(100).optional(),
});

const linkProviderSchema = z.object({
  linkToken: z.string().min(1),
  password: z.string().min(1),
});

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
export const authRouter = Router();

function issueSession(user: User) {
  const tokenPayload = { sub: user.id, username: user.username, role: user.role };
  return {
    token: signAccessToken(tokenPayload),
    refreshToken: signRefreshToken(tokenPayload),
    user,
  };
}

function makeSafeUsername(email: string): string {
  const base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 24);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'educator'}_${suffix}`;
}

authRouter.post('/login', loginRateLimiter(), async (req, res, next) => {
  try {
    const { username, password } = loginSchema.parse(req.body);
    const found = await userRepo.findByUsernameWithPassword(username.trim());

    if (!found) {
      await recordAudit({
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: `Failed login attempt for identifier=${username}`,
      });
      throw new UnauthorizedError('Invalid username or password');
    }

    if (found.approvalStatus === 'PENDING') {
      throw new AppError(
        403,
        'ACCOUNT_PENDING',
        'Your educator account is awaiting administrator approval.',
      );
    }

    if (found.approvalStatus === 'REJECTED' || !found.isActive || !found.passwordHash) {
      await recordAudit({
        userId: found.id,
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: `Inactive or unapproved account login attempt for ${found.username}`,
      });
      throw new UnauthorizedError('Invalid username or password');
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      await recordAudit({
        userId: found.id,
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: `Invalid password for username=${found.username}`,
      });
      throw new UnauthorizedError('Invalid username or password');
    }

    const { passwordHash: _omitted, ...safeUser } = found;
    void _omitted;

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

// Public Educator Registration -> always creates PENDING EDUCATOR (never ADMIN or active)
authRouter.post('/register', async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);

    const existingUser = await userRepo.findByUsernameWithPassword(input.username);
    if (existingUser) {
      throw new ValidationError(`Username "${input.username}" is already taken`);
    }
    const existingEmail = await userRepo.findByEmail(input.email);
    if (existingEmail) {
      throw new ValidationError(`Email "${input.email}" is already registered`);
    }

    const passwordHash = await hashPassword(input.password);
    const pending = await userRepo.createPendingEducator({
      fullName: input.fullName,
      username: input.username,
      email: input.email,
      passwordHash,
    });

    await recordAudit({
      userId: pending.id,
      action: 'EDUCATOR_REGISTRATION_REQUESTED',
      resource: `USER:${pending.id}`,
      details: `Pending educator registration for ${pending.username}`,
    });

    res.status(201).json({
      status: 'PENDING',
      message:
        'Your educator account request has been submitted and is awaiting administrator approval.',
    });
  } catch (err) {
    next(err);
  }
});

// Password Recovery: identical response whether email exists or not; single-use expiring token; never log token
authRouter.post('/forgot-password', recoveryRateLimiter(), async (req, res, next) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const user = await userRepo.findByEmail(email);

    if (user && user.isActive && user.approvalStatus === 'APPROVED') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256Token(rawToken);
      const expiresAt = new Date(Date.now() + config.PASSWORD_RESET_TTL_MINUTES * 60_000);

      await userRepo.createPasswordResetToken(user.id, tokenHash, expiresAt);

      const resetUrl = `${config.CLIENT_ORIGIN}/#/reset-password?token=${rawToken}`;
      await sendEmail({
        to: user.email,
        subject: 'Reset your MindSpark password',
        text: `Use this link to set a new MindSpark password (valid for ${config.PASSWORD_RESET_TTL_MINUTES} minutes): ${resetUrl}`,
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
    const record = await userRepo.findValidPasswordResetToken(tokenHash);

    if (!record || record.usedAt !== null || record.expiresAt.getTime() < Date.now()) {
      throw new ValidationError('This password reset link is invalid or has expired.');
    }

    const passwordHash = await hashPassword(newPassword);
    await userRepo.consumePasswordResetTokenAndUpdatePassword(
      record.id,
      record.userId,
      passwordHash,
    );

    await recordAudit({
      userId: record.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      resource: `USER:${record.userId}`,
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

async function handleProviderSignIn(
  provider: 'google' | 'apple',
  sub: string,
  email: string | undefined,
  fullName: string | undefined,
) {
  const bySub =
    provider === 'google'
      ? await userRepo.findByGoogleSub(sub)
      : await userRepo.findByAppleSub(sub);

  if (bySub) {
    if (bySub.approvalStatus === 'PENDING') {
      throw new AppError(
        403,
        'ACCOUNT_PENDING',
        'Your educator account is awaiting administrator approval.',
      );
    }
    if (bySub.approvalStatus === 'REJECTED' || !bySub.isActive) {
      throw new ForbiddenError('This account is not active.');
    }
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

  const existingByEmail = await userRepo.findByEmail(email);
  if (existingByEmail) {
    // Require proof of ownership before linking an external provider to an existing password account
    const linkToken = signLinkToken({ provider, sub, email });
    return {
      kind: 'LINK_REQUIRED' as const,
      data: {
        code: 'LINK_REQUIRED' as const,
        message: `An account with ${email} already exists. Enter your MindSpark password to link it.`,
        provider,
        email,
        linkToken,
      },
    };
  }

  const pending = await userRepo.createPendingEducator({
    username: makeSafeUsername(email),
    email,
    fullName: fullName || email.split('@')[0],
    googleSub: provider === 'google' ? sub : undefined,
    appleSub: provider === 'apple' ? sub : undefined,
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
      message:
        'Your educator account request has been submitted and is awaiting administrator approval.',
    },
  };
}

authRouter.post('/google', async (req, res, next) => {
  try {
    if (!config.GOOGLE_CLIENT_ID) {
      throw new AppError(
        503,
        'PROVIDER_NOT_CONFIGURED',
        'Google Sign-In is not configured on this server. Set GOOGLE_CLIENT_ID in the server environment.',
      );
    }
    const { idToken } = googleAuthSchema.parse(req.body);
    const verified = await oauthVerifiers.verifyGoogle(idToken, config.GOOGLE_CLIENT_ID);
    const result = await handleProviderSignIn(
      'google',
      verified.sub,
      verified.email,
      verified.fullName,
    );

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
        'Sign in with Apple is not configured on this server. Set APPLE_CLIENT_ID in the server environment.',
      );
    }
    const { idToken, fullName } = appleAuthSchema.parse(req.body);
    const verified = await oauthVerifiers.verifyApple(idToken, config.APPLE_CLIENT_ID);
    const result = await handleProviderSignIn('apple', verified.sub, verified.email, fullName);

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

authRouter.post('/link-provider', async (req, res, next) => {
  try {
    const { linkToken, password } = linkProviderSchema.parse(req.body);
    const payload = verifyLinkToken(linkToken);

    const found = await userRepo.findByUsernameWithPassword(payload.email);
    if (!found || !found.passwordHash) {
      throw new UnauthorizedError('Password verification is required to link this account.');
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Incorrect password. Account linking cancelled.');
    }

    if (found.approvalStatus === 'PENDING') {
      throw new AppError(
        403,
        'ACCOUNT_PENDING',
        'Your educator account is awaiting administrator approval.',
      );
    }

    const updated = await userRepo.linkProviderSub(found.id, payload.provider, payload.sub);
    await recordAudit({
      userId: updated.id,
      action: `LINK_${payload.provider.toUpperCase()}_ACCOUNT`,
      resource: `USER:${updated.id}`,
    });

    res.json(issueSession(updated));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const payload = verifyRefreshToken(refreshToken);
    const user = await userRepo.findById(payload.sub);
    if (!user || !user.isActive || user.approvalStatus !== 'APPROVED') {
      throw new UnauthorizedError('User account is inactive or unapproved');
    }

    const token = signAccessToken({ sub: user.id, username: user.username, role: user.role });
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
    res.json({ user });
  } catch (err) {
    next(err);
  }
});
