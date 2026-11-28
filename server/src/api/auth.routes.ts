import { Router } from 'express';
import { z } from 'zod';
import {
  loginRateLimiter,
  requireAuth,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '@infra/authentication/index.js';
import { UnauthorizedError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { PrismaUserRepository } from '@data/repositories/prisma.repositories.js';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const userRepo = new PrismaUserRepository();
export const authRouter = Router();

authRouter.post('/login', loginRateLimiter(), async (req, res, next) => {
  try {
    const { username, password } = loginSchema.parse(req.body);
    const found = await userRepo.findByUsernameWithPassword(username);

    if (!found || !found.isActive) {
      await recordAudit({
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: `Failed login attempt for username=${username}`,
      });
      throw new UnauthorizedError('Invalid username or password');
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      await recordAudit({
        userId: found.id,
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        details: `Invalid password for username=${username}`,
      });
      throw new UnauthorizedError('Invalid username or password');
    }

    const { passwordHash: _omitted, ...safeUser } = found;
    void _omitted;

    const tokenPayload = { sub: safeUser.id, username: safeUser.username, role: safeUser.role };
    const token = signAccessToken(tokenPayload);
    const refreshToken = signRefreshToken(tokenPayload);

    await recordAudit({
      userId: safeUser.id,
      action: 'LOGIN_SUCCESS',
      resource: 'AUTH',
      details: `User ${safeUser.username} (${safeUser.role}) logged in`,
    });

    res.json({ token, refreshToken, user: safeUser });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const payload = verifyRefreshToken(refreshToken);
    const user = await userRepo.findById(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('User account is inactive or missing');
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
