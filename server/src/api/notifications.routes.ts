import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import { notificationService } from '@service/notification_service/index.js';
import { setServerTiming } from '@infra/monitoring/serverTiming.js';
import type { NotificationType } from '@shared/types/notification.types.js';

const NOTIFICATION_TYPES = [
  'SESSION_COMPLETED',
  'REWARD_UNLOCKED',
  'OBSERVATION_ADDED',
  'ASSIGNMENT_UPDATED',
  'WEEKLY_REPORT_READY',
] as const;

const listQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  type: z.enum(NOTIFICATION_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  cursor: z.string().min(1).max(120).optional(),
});

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const query = listQuerySchema.parse(req.query);
    const result = await notificationService.listForUser(req.user!.sub, {
      unreadOnly: query.unreadOnly,
      type: query.type as NotificationType | undefined,
      limit: query.limit,
      cursor: query.cursor,
      actorRole: req.user!.role,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

notificationsRouter.get('/unread-count', async (req, res, next) => {
  const started = performance.now();
  try {
    const unreadCount = await notificationService.getUnreadCount(req.user!.sub, req.user!.role);
    const queryDone = performance.now();
    setServerTiming(res, {
      authMs: 0,
      queryMs: queryDone - started,
      serializeMs: performance.now() - queryDone,
      details: { notification: queryDone - started },
    });
    res.json({ unreadCount });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/:notificationId/read', async (req, res, next) => {
  try {
    const result = await notificationService.markRead(
      req.user!.sub,
      String(req.params.notificationId),
      req.user!.role,
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    const result = await notificationService.markAllRead(req.user!.sub, req.user!.role);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

notificationsRouter.get('/email-status', (_req, res) => {
  res.json(notificationService.getEmailDeliveryStatus());
});

notificationsRouter.post('/test-email', async (req, res, next) => {
  try {
    const result = await notificationService.sendTestEmail(req.user!.sub);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
